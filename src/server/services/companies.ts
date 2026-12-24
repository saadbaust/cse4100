import "server-only";
import { asc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { simpleCompanyName } from "@/lib/company-name";
import { getDb, type Database, type Transaction } from "@/server/db";
import { companies, semesters, teamPlacements, teams } from "@/server/db/schema";
import { logActivity } from "./activity";
import { isDuplicate, UserError } from "./errors";
import { lockSettings } from "./setup";

type Entry = { placementId: string; teamId: string; semesterId: string; semester: string; locked: boolean; status: string; groupNumber: number | null; isActive: boolean };
export type Company = {
  /** The ID of a saved company, or its name in small letters. */
  key: string;
  savedId: string | null;
  name: string;
  address: string;
  website: string | null;
  entries: Entry[];
  /** Other companies with nearly the same name. */
  similar: boolean;
};

const nameKey = (name: string) => `name:${name.trim().toLowerCase()}`;

/** Every company that a team has named, also the ones that nobody has checked yet. */
async function readCompanies(db: Database | Transaction): Promise<Company[]> {
  const [saved, rows] = [
    await db.select().from(companies).orderBy(asc(companies.name)),
    await db
      .select({
        placementId: teamPlacements.id,
        companyId: teamPlacements.companyId,
        name: teamPlacements.companyName,
        address: teamPlacements.address,
        website: teamPlacements.website,
        isActive: teamPlacements.isActive,
        teamId: teams.id,
        status: teams.status,
        groupNumber: teams.groupNumber,
        semesterId: semesters.id,
        semester: semesters.name,
        archivedAt: semesters.archivedAt,
      })
      .from(teamPlacements)
      .innerJoin(teams, eq(teams.id, teamPlacements.teamId))
      .innerJoin(semesters, eq(semesters.id, teams.semesterId))
      .where(ne(teamPlacements.companyName, ""))
      .orderBy(asc(semesters.createdAt), asc(teams.groupNumber), asc(teams.submittedAt)),
  ];
  const list = new Map<string, Company>();
  const byName = new Map<string, Company>();
  for (const { id, name, address, website } of saved) {
    const company: Company = { key: id, savedId: id, name, address, website, entries: [], similar: false };
    list.set(id, company);
    byName.set(nameKey(name), company);
  }
  for (const { companyId, name, address, website, archivedAt, ...entry } of rows) {
    let company = (companyId && list.get(companyId)) || byName.get(nameKey(name));
    if (!company) {
      company = { key: nameKey(name), savedId: null, name, address, website, entries: [], similar: false };
      list.set(company.key, company);
      byName.set(company.key, company);
    }
    company.entries.push({ ...entry, locked: archivedAt !== null });
  }
  return [...list.values()];
}

/** In the order of the names. Companies that are probably the same stand together. */
export async function listCompanies(): Promise<Company[]> {
  const list = (await readCompanies(getDb())).map((company) => ({ ...company, simple: simpleCompanyName(company.name) }));
  const count = new Map<string, number>();
  for (const { simple } of list) count.set(simple, (count.get(simple) ?? 0) + 1);
  return list
    .map((company) => ({ ...company, similar: count.get(company.simple)! > 1 }))
    .sort((a, b) => a.simple.localeCompare(b.simple) || a.name.localeCompare(b.name));
}

const key = z.string().min(1).max(200);
export const mergeSchema = z
  .object({ keys: z.array(key).min(2, "Tick at least two companies.").max(50, "Merge at most 50 companies at once."), keep: key })
  .refine(({ keys, keep }) => keys.includes(keep), "Choose which name stays.");

/**
 * Puts several spellings of one company together. Teams in open semesters get its name, address and website.
 * In a locked semester, everything stays as it was written. Returns the approved teams whose folder needs a new name.
 */
export async function mergeCompanies({ keys, keep }: z.output<typeof mergeSchema>, userId: string): Promise<string[]> {
  return getDb()
    .transaction(async (tx) => {
      await lockSettings(tx);
      // Nobody can lock a semester or register a team while the companies are changing.
      await tx.select({ id: semesters.id }).from(semesters).orderBy(asc(semesters.id)).for("update");
      const chosen = (await readCompanies(tx)).filter((company) => keys.includes(company.key));
      const target = chosen.find((company) => company.key === keep);
      if (!target || chosen.length !== new Set(keys).size) throw new UserError("This list has changed in the meantime. Reload the page.");
      const { name, address, website } = target;
      const id = target.savedId ?? (await tx.insert(companies).values({ name, address, website }).returning({ id: companies.id }))[0]!.id;

      const entries = chosen.flatMap((company) => company.entries);
      const open = entries.filter(({ locked }) => !locked).map(({ placementId }) => placementId);
      const locked = entries.filter((entry) => entry.locked).map(({ placementId }) => placementId);
      if (open.length > 0) await tx.update(teamPlacements).set({ companyId: id, companyName: name, address, website }).where(inArray(teamPlacements.id, open));
      if (locked.length > 0) await tx.update(teamPlacements).set({ companyId: id }).where(inArray(teamPlacements.id, locked));
      const others = chosen.flatMap(({ savedId }) => (savedId && savedId !== id ? [savedId] : []));
      if (others.length > 0) await tx.delete(companies).where(inArray(companies.id, others));

      await logActivity(tx, "Merged companies", userId, { detail: `${chosen.filter((company) => company !== target).map((company) => company.name).join(", ")} → ${name}` });
      const renamed = chosen.filter((company) => company !== target).flatMap((company) => company.entries);
      const teamIds = renamed.filter((entry) => !entry.locked && entry.isActive && entry.status === "approved").map(({ teamId }) => teamId);
      if (teamIds.length > 0) await tx.update(teams).set({ filedAt: sql`NULL` }).where(inArray(teams.id, teamIds));
      return teamIds;
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError("This list has changed in the meantime. Reload the page.");
      throw error;
    });
}
