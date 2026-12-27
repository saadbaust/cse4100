import "server-only";
import { and, eq } from "drizzle-orm";
import { isSameCompany } from "@/lib/company-name";
import { groupName } from "@/lib/groups";
import { progressOf, type Step, stepOptions } from "@/lib/progress";
import { getDb } from "@/server/db";
import { teamPlacements } from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { requireEditable } from "./semesters";
import { lockTeam } from "./teams";

const steps = {
  emailed: { column: "emailedAt", action: "Emailed a company" },
  confirmed: { column: "confirmedAt", action: "Company confirmed" },
  "documents-ready": { column: "documentsReadyAt", action: "Documents ready" },
  collected: { column: "collectedAt", action: "Documents collected" },
  declined: { column: "declinedAt", action: "Company declined" },
} as const;

/** Marks a step as done, or takes it back. The steps can't be skipped. */
export async function setStep(semesterId: string, teamId: string, step: Step, done: boolean, userId: string) {
  const { column, action } = steps[step];
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    const team = await lockTeam(tx, semesterId, teamId);
    const active = and(eq(teamPlacements.teamId, teamId), teamPlacements.isActive);
    const [placement] = await tx.select().from(teamPlacements).where(active);
    if (done && !placement!.companyName) throw new UserError("Enter the company of this group first.");
    const { next, back } = stepOptions(progressOf(team.status, placement!));
    if (done ? !next.includes(step) : back !== step) throw new UserError("This team has changed in the meantime. Reload the page.");
    await tx.update(teamPlacements).set({ [column]: done ? new Date() : null }).where(active);
    if (done) await logActivity(tx, action, userId, { semesterId, teamId, detail: placement!.companyName });
    else await logActivity(tx, "Took back a step", userId, { semesterId, teamId, detail: action });
  });
}

/** After one email for several groups of a company. All are marked, or none. A group that was marked in the meantime keeps its time. */
export async function markEmailed(semesterId: string, teamIds: string[], userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    let company: string | undefined;
    // Always in the same order, so that two teachers never wait for each other.
    for (const teamId of [...new Set(teamIds)].sort()) {
      const team = await lockTeam(tx, semesterId, teamId);
      const active = and(eq(teamPlacements.teamId, teamId), teamPlacements.isActive);
      const [placement] = await tx.select().from(teamPlacements).where(active);
      const { companyName, emailedAt, declinedAt } = placement!;
      company ??= companyName;
      if (team.status !== "approved" || declinedAt || !companyName || !isSameCompany(companyName, company)) {
        const name = team.groupNumber === null ? "A group" : groupName(team.groupNumber);
        throw new UserError(`${name} has changed in the meantime, so no group was marked. Reload the page.`);
      }
      if (emailedAt) continue;
      await tx.update(teamPlacements).set({ emailedAt: new Date() }).where(active);
      await logActivity(tx, steps.emailed.action, userId, { semesterId, teamId, detail: companyName });
    }
  });
}
