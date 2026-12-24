import "server-only";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { fullCompanyText, simpleCompanyName } from "@/lib/company-name";
import { line } from "@/lib/contact";
import { getDb, type Transaction } from "@/server/db";
import { fullCompanies, teamMembers, teamPlacements, teams } from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { requireEditable } from "./semesters";

export const fullCompanySchema = z.object({ name: line("Enter the company name.", 150, "The company name is too long.") });

export async function listFullCompanies(semesterId: string) {
  return getDb()
    .select({ id: fullCompanies.id, name: fullCompanies.name, simpleName: fullCompanies.simpleName })
    .from(fullCompanies)
    .where(eq(fullCompanies.semesterId, semesterId))
    .orderBy(asc(fullCompanies.name));
}

/** Every company of this semester with its waiting and approved teams. The spellings of one company are counted together. */
export async function listCompanyUse(semesterId: string) {
  const [full, rows] = await Promise.all([
    listFullCompanies(semesterId),
    getDb()
      .select({
        name: teamPlacements.companyName,
        students: sql<number>`(SELECT count(*)::int FROM ${teamMembers} WHERE ${teamMembers.teamId} = ${teams.id})`,
      })
      .from(teams)
      .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
      .where(and(eq(teams.semesterId, semesterId), ne(teams.status, "rejected"), ne(teamPlacements.companyName, "")))
      .orderBy(asc(teams.submittedAt)),
  ]);
  const list = new Map(full.map(({ id, name, simpleName }) => [simpleName, { name, fullId: id as string | null, teams: 0, students: 0 }]));
  for (const { name, students } of rows) {
    const key = simpleCompanyName(name);
    const company = list.get(key) ?? { name, fullId: null, teams: 0, students: 0 };
    list.set(key, { ...company, teams: company.teams + 1, students: company.students + students });
  }
  return [...list.values()].sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
}

/** The semester is locked with "update", so a team that registers at this moment is either saved before or refused. */
export async function addFullCompany(semesterId: string, name: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const [added] = await tx.insert(fullCompanies).values({ semesterId, name, simpleName: simpleCompanyName(name) }).onConflictDoNothing().returning();
    if (!added) throw new UserError("This company is already in the list.");
    await logActivity(tx, "Marked a company as full", userId, { semesterId, detail: name });
  });
}

export async function removeFullCompany(semesterId: string, id: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const [removed] = await tx
      .delete(fullCompanies)
      .where(and(eq(fullCompanies.id, id), eq(fullCompanies.semesterId, semesterId)))
      .returning();
    if (removed) await logActivity(tx, "Opened a full company again", userId, { semesterId, detail: removed.name });
  });
}

/** For what leaders send. Teachers may still put a team there. */
export async function requireFreeCompany(tx: Transaction, semesterId: string, name: string) {
  const [full] = await tx
    .select({ id: fullCompanies.id })
    .from(fullCompanies)
    .where(and(eq(fullCompanies.semesterId, semesterId), eq(fullCompanies.simpleName, simpleCompanyName(name))));
  if (full) throw new UserError(fullCompanyText(name));
}
