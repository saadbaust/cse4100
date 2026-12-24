import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { fullCompanyText, isSameCompany, simpleCompanyName } from "@/lib/company-name";
import { line } from "@/lib/contact";
import { type CompanyInfo, companyInfoSchema } from "@/lib/registration";
import { type Database, getDb, type Transaction } from "@/server/db";
import { companies, semesterCompanies, teamMembers, teamPlacements, teams } from "@/server/db/schema";
import { logActivity } from "./activity";
import { isDuplicate, UserError } from "./errors";
import { requireEditable } from "./semesters";

type Info = Omit<CompanyInfo, "website"> & { website: string | null };
type Entry = { placementId: string; teamId: string; status: string; groupNumber: number | null; students: number };
export type SemesterCompany = {
  /** The ID of a marked company, or a short sum of the details that a team has typed. */
  key: string;
  info: Info;
  isMain: boolean;
  isFull: boolean;
  /** Another company in the list has nearly the same name. */
  similar: boolean;
  entries: Entry[];
  students: number;
};

const EMPTY = { website: null, address: "", contactName: "", contactDesignation: "", contactEmail: "", contactPhone: "" };
const pick = ({ companyName, website, address, contactName, contactDesignation, contactEmail, contactPhone }: Info): Info => ({
  companyName, website, address, contactName, contactDesignation, contactEmail, contactPhone,
});
const sumOf = (info: Info) => createHash("sha256").update(JSON.stringify(Object.values(pick(info)))).digest("hex").slice(0, 32);
type Marked = typeof semesterCompanies.$inferSelect;
const infoOf = (row: Marked): Info => ({
  companyName: row.name, website: row.website, address: row.address ?? "", contactName: row.contactName ?? "",
  contactDesignation: row.contactDesignation ?? "", contactEmail: row.contactEmail ?? "", contactPhone: row.contactPhone ?? "",
});

const inSemester = (semesterId: string) => eq(semesterCompanies.semesterId, semesterId);
const readMarked = (db: Database | Transaction, semesterId: string) =>
  db.select().from(semesterCompanies).where(inSemester(semesterId)).orderBy(asc(semesterCompanies.name));

/** The companies of the waiting and approved teams as they are now, and the marked ones. */
async function readList(db: Database | Transaction, semesterId: string): Promise<SemesterCompany[]> {
  const marked = await readMarked(db, semesterId);
  const rows = await db
    .select({
      placement: teamPlacements,
      status: teams.status,
      groupNumber: teams.groupNumber,
      students: sql<number>`(SELECT count(*)::int FROM ${teamMembers} WHERE ${teamMembers.teamId} = ${teams.id})`,
    })
    .from(teamPlacements)
    .innerJoin(teams, eq(teams.id, teamPlacements.teamId))
    .where(and(eq(teams.semesterId, semesterId), ne(teams.status, "rejected"), teamPlacements.isActive, ne(teamPlacements.companyName, "")))
    .orderBy(asc(teams.groupNumber), asc(teams.submittedAt));

  const list = new Map<string, SemesterCompany>();
  const add = (sum: string, key: string, info: Info, isMain: boolean) => {
    const company = { key, info, isMain, isFull: false, similar: false, entries: [], students: 0 };
    list.set(sum, company);
    return company;
  };
  for (const row of marked) if (row.isMain) add(sumOf(infoOf(row)), row.id, infoOf(row), true);
  for (const { placement, students, ...team } of rows) {
    const info = pick(placement);
    const sum = sumOf(info);
    const company: SemesterCompany = list.get(sum) ?? add(sum, sum, info, false);
    company.entries.push({ placementId: placement.id, teamId: placement.teamId, students, ...team });
    company.students += students;
  }
  const names = new Set([...list.values()].map(({ info }) => simpleCompanyName(info.companyName)));
  for (const row of marked) if (!row.isMain && !names.has(row.simpleName)) add(row.id, row.id, { companyName: row.name, ...EMPTY }, false);

  const full = new Set(marked.filter(({ isFull }) => isFull).map(({ simpleName }) => simpleName));
  const all = [...list.values()].map((company) => ({ company, simple: simpleCompanyName(company.info.companyName) }));
  const total = (name: string) => all.reduce((sum, { company, simple }) => (simple === name ? sum + company.students : sum), 0);
  // The largest first. Companies that are probably the same stand together, and the main one leads them.
  return all
    .sort(
      (a, b) =>
        total(b.simple) - total(a.simple) || a.simple.localeCompare(b.simple) ||
        Number(b.company.isMain) - Number(a.company.isMain) || b.company.students - a.company.students,
    )
    .map(({ company, simple }) => ({ ...company, isFull: full.has(simple), similar: all.filter((other) => other.simple === simple).length > 1 }));
}

export const listSemesterCompanies = (semesterId: string) => readList(getDb(), semesterId);

export const findSemesterCompany = async (semesterId: string, key: string) => (await listSemesterCompanies(semesterId)).find((company) => company.key === key) ?? null;

/** What leaders may see before they choose: no contact person, email or phone number. */
export async function listCompanyChoices(semesterId: string) {
  const marked = await readMarked(getDb(), semesterId);
  return {
    mains: marked.filter(({ isMain }) => isMain).map(({ id, name, address, website, isFull }) => ({ id, name, address: address!, website, isFull })),
    full: marked.filter(({ isFull }) => isFull).map(({ name }) => name),
  };
}

// ---------- Changes by a teacher ----------

const CHANGED = "This list has changed in the meantime. Reload the page.";
const TAKEN = "Another main company already has this name. Tick both companies and merge them.";
export const companyKey = z.string().regex(/^[0-9a-f-]{32,36}$/, CHANGED);

/** Teams that register or change at the same moment wait, because the semester is locked with "update". */
async function change<Result>(semesterId: string, work: (tx: Transaction, list: SemesterCompany[]) => Promise<Result>) {
  return getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId, "update");
      return work(tx, await readList(tx, semesterId));
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError(TAKEN);
      throw error;
    });
}

function find(list: SemesterCompany[], key: string) {
  const company = list.find((item) => item.key === key);
  if (!company) throw new UserError(CHANGED);
  return company;
}

/** Leaders get these details without typing them, so they must be complete. */
function requireComplete({ website, ...info }: Info): CompanyInfo {
  const result = companyInfoSchema.safeParse({ ...info, website: website ?? "" });
  if (!result.success) throw new UserError(`Correct “${info.companyName}” with Edit first. ${result.error.issues[0]!.message}`);
  return result.data;
}

/** Gives teams the same details. Their dates, kind of work and steps stay. Returns the approved teams whose folder needs a new name. */
async function align(tx: Transaction, entries: Entry[], info: CompanyInfo): Promise<string[]> {
  if (entries.length === 0) return [];
  const ids = entries.map(({ placementId }) => placementId);
  const before = await tx.select().from(teamPlacements).where(inArray(teamPlacements.id, ids));
  await tx.update(teamPlacements).set(info).where(inArray(teamPlacements.id, ids));

  const renamed = before.filter((row) => row.companyName !== info.companyName);
  if (renamed.length === 0) return [];
  const renamedIds = renamed.map(({ id }) => id);
  await tx.update(teamPlacements).set({ companyId: null }).where(and(inArray(teamPlacements.id, renamedIds), isNull(teamPlacements.verifiedAt)));
  const verified = renamed.filter(({ verifiedAt }) => verifiedAt).map(({ id }) => id);
  if (verified.length > 0) {
    await tx.insert(companies).values({ name: info.companyName, website: info.website, address: info.address }).onConflictDoNothing();
    const [saved] = await tx.select({ id: companies.id }).from(companies).where(sql`lower(${companies.name}) = lower(${info.companyName})`);
    await tx.update(teamPlacements).set({ companyId: saved!.id }).where(inArray(teamPlacements.id, verified));
  }
  const approved = entries.filter(({ placementId, status }) => status === "approved" && renamedIds.includes(placementId)).map(({ teamId }) => teamId);
  if (approved.length > 0) await tx.update(teams).set({ filedAt: null }).where(inArray(teams.id, approved));
  return approved;
}

const values = ({ companyName, ...info }: CompanyInfo) => ({ name: companyName, simpleName: simpleCompanyName(companyName), ...info });

async function saveMain(tx: Transaction, semesterId: string, info: CompanyInfo, isFull: boolean) {
  const [saved] = await tx
    .insert(semesterCompanies)
    .values({ semesterId, ...values(info), isFull, isMain: true })
    // A company that was only marked as full gets its details. Another main company is not replaced.
    .onConflictDoUpdate({ target: [semesterCompanies.semesterId, semesterCompanies.simpleName], set: { ...values(info), isFull, isMain: true }, setWhere: sql`NOT ${semesterCompanies.isMain}` })
    .returning({ id: semesterCompanies.id });
  if (!saved) throw new UserError(TAKEN);
}

export async function setMain(semesterId: string, key: string, isMain: boolean, userId: string): Promise<string[]> {
  return change(semesterId, async (tx, list) => {
    const company = find(list, key);
    if (company.isMain === isMain) return [];
    const detail = company.info.companyName;
    if (!isMain) {
      const row = and(inSemester(semesterId), eq(semesterCompanies.id, key));
      if (company.isFull) await tx.update(semesterCompanies).set({ isMain: false }).where(row);
      else await tx.delete(semesterCompanies).where(row);
      await logActivity(tx, "Removed a main company", userId, { semesterId, detail });
      return [];
    }
    const info = requireComplete(company.info);
    await saveMain(tx, semesterId, info, company.isFull);
    await logActivity(tx, "Made a main company", userId, { semesterId, detail });
    return align(tx, company.entries, info);
  });
}

async function markFull(tx: Transaction, semesterId: string, name: string, userId: string) {
  await tx
    .insert(semesterCompanies)
    .values({ semesterId, name, simpleName: simpleCompanyName(name), isFull: true, isMain: false })
    .onConflictDoUpdate({ target: [semesterCompanies.semesterId, semesterCompanies.simpleName], set: { isFull: true } });
  await logActivity(tx, "Marked a company as full", userId, { semesterId, detail: name });
}

/** Every spelling of the name is full, or none. */
export async function setFull(semesterId: string, key: string, isFull: boolean, userId: string) {
  await change(semesterId, async (tx, list) => {
    const { info, isFull: before } = find(list, key);
    if (before === isFull) return;
    if (isFull) return markFull(tx, semesterId, info.companyName, userId);
    const row = and(inSemester(semesterId), eq(semesterCompanies.simpleName, simpleCompanyName(info.companyName)));
    await tx.update(semesterCompanies).set({ isFull: false }).where(row);
    await tx.delete(semesterCompanies).where(and(row, eq(semesterCompanies.isMain, false)));
    await logActivity(tx, "Opened a full company again", userId, { semesterId, detail: info.companyName });
  });
}

export const fullNameSchema = z.object({ name: line("Enter the company name.", 150, "The company name is too long.") });
/** Also for a company that no team has entered yet. */
export const addFullCompany = (semesterId: string, name: string, userId: string) => change(semesterId, (tx) => markFull(tx, semesterId, name, userId));

/** Changes the company for all its groups at once. */
export async function editCompany(semesterId: string, key: string, info: CompanyInfo, userId: string): Promise<string[]> {
  return change(semesterId, async (tx, list) => {
    const company = find(list, key);
    if (company.isMain) await tx.update(semesterCompanies).set(values(info)).where(and(inSemester(semesterId), eq(semesterCompanies.id, key)));
    else if (company.entries.length === 0) {
      // Nobody has typed its details, so this is the only place for them.
      await tx.update(semesterCompanies).set({ ...values(info), isMain: true }).where(and(inSemester(semesterId), eq(semesterCompanies.id, key)));
    } else if (company.isFull && !company.similar) {
      const row = eq(semesterCompanies.simpleName, simpleCompanyName(company.info.companyName));
      await tx.update(semesterCompanies).set({ name: info.companyName, simpleName: simpleCompanyName(info.companyName) }).where(and(inSemester(semesterId), row));
    }
    await logActivity(tx, "Changed a company", userId, { semesterId, detail: info.companyName });
    return align(tx, company.entries, info);
  });
}

export const mergeSchema = z
  .object({ keys: z.array(companyKey).min(2, "Tick at least two companies.").max(50, "Merge at most 50 companies at once."), keep: companyKey })
  .refine(({ keys, keep }) => keys.includes(keep), "Choose the main company.");

/** One of the ticked companies becomes the main one, and the groups of all others get its details. */
export async function mergeCompanies(semesterId: string, { keys, keep }: z.output<typeof mergeSchema>, userId: string): Promise<string[]> {
  return change(semesterId, async (tx, list) => {
    const chosen = [...new Set(keys)].map((key) => find(list, key));
    const target = find(chosen, keep);
    const info = requireComplete(target.info);
    const mains = chosen.filter(({ isMain }) => isMain).map(({ key }) => key);
    if (mains.length > 0) await tx.delete(semesterCompanies).where(and(inSemester(semesterId), inArray(semesterCompanies.id, mains)));
    // A name stays full while another company in the list still has it.
    const rest = list.filter((company) => !chosen.includes(company));
    const gone = chosen.filter(({ info: { companyName } }) => !rest.some((other) => isSameCompany(other.info.companyName, companyName)));
    const names = gone.map((company) => simpleCompanyName(company.info.companyName));
    if (names.length > 0) await tx.delete(semesterCompanies).where(and(inSemester(semesterId), eq(semesterCompanies.isMain, false), inArray(semesterCompanies.simpleName, names)));
    await saveMain(tx, semesterId, info, chosen.some(({ isFull }) => isFull));
    const others = chosen.filter((company) => company !== target).map((company) => company.info.companyName);
    await logActivity(tx, "Merged companies", userId, { semesterId, detail: `${others.join(", ")} → ${info.companyName}` });
    return align(tx, chosen.flatMap(({ entries }) => entries), info);
  });
}

/** Only for a company without a group. The others disappear when their last group leaves them. */
export async function deleteCompany(semesterId: string, key: string, userId: string) {
  await change(semesterId, async (tx, list) => {
    const company = find(list, key);
    if (company.entries.length > 0) throw new UserError("A group still has this company, so it can't be deleted.");
    await tx.delete(semesterCompanies).where(and(inSemester(semesterId), eq(semesterCompanies.id, key)));
    await logActivity(tx, "Deleted a company", userId, { semesterId, detail: company.info.companyName });
  });
}

// ---------- For the forms of the teams ----------

const chosenSchema = z.object({ mainId: z.uuid() });

/** A person who chooses a main company sends only its ID. The details come from the database. */
export async function fillMain(input: unknown, semesterOf: () => Promise<string>): Promise<unknown> {
  const mainId = chosenSchema.safeParse(input).data?.mainId;
  if (!mainId) return input;
  const [row] = await getDb()
    .select()
    .from(semesterCompanies)
    .where(and(inSemester(await semesterOf()), eq(semesterCompanies.id, mainId), semesterCompanies.isMain));
  if (!row) throw new UserError("This company is not in the list any more. Reload the page.");
  const { companyName: name, website, address, ...contact } = infoOf(row);
  return { ...(input as object), company: { name, website: website ?? "", address }, ...contact };
}

/** Every team at a main company gets its details, also when the name was typed. Leaders can't choose a full company, but teachers can. */
export async function withMain<Details extends { companyName: string }>(tx: Transaction, semesterId: string, details: Details, by: "leader" | "teacher"): Promise<Details> {
  const [row] = await tx
    .select()
    .from(semesterCompanies)
    .where(and(inSemester(semesterId), eq(semesterCompanies.simpleName, simpleCompanyName(details.companyName))));
  if (row?.isFull && by === "leader") throw new UserError(fullCompanyText(details.companyName));
  return row?.isMain ? { ...details, ...infoOf(row) } : details;
}
