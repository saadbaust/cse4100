import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { type MemberChange, memberChangeSchema, type Placement } from "@/lib/registration";
import { getDb } from "@/server/db";
import { changeRequests, studentLocks, students, teamMembers, teamPlacements, teams } from "@/server/db/schema";
import { logActivity } from "./activity";
import { isDuplicate, UserError } from "./errors";
import { takeAttempt } from "./rate-limits";
import { checkMembers, findOwnTeam, readPlacement } from "./registration";
import { requireEditable } from "./semesters";
import { lockTeam, markVerified, tryToFile } from "./teams";

/** The company details with everything that is saved for a team. */
const savedPlacement = z.object({
  companyId: z.uuid().nullable(),
  companyName: z.string(),
  website: z.string().nullable(),
  address: z.string(),
  contactName: z.string(),
  contactDesignation: z.string(),
  contactEmail: z.string(),
  contactPhone: z.string(),
  typeOfWork: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
});

const labels = { members: "Members", company: "Company" } as const;

async function requireApproved(userId: string) {
  const own = await findOwnTeam(userId);
  if (own?.team.status !== "approved") throw new UserError("You can ask for a change after your team is approved.");
  if (!(await takeAttempt(`change-request:${userId}`, { limit: 20, minutes: 60 }))) {
    throw new UserError("Too many requests. Please wait an hour and try again.");
  }
  return own.team;
}

/** A new request replaces an older one of the same kind that nobody has answered yet. */
export async function askForMembers(change: MemberChange, userId: string) {
  const team = await requireApproved(userId);
  if (change.remove.includes(team.leaderStudentId)) throw new UserError("The team leader can't be removed. Talk to your course teacher.");
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, team.semesterId);
    if (change.add.length > 0) await checkMembers(tx, team.semesterId, change.add);
    const known = await tx
      .select({ id: teamMembers.studentId })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, team.id), inArray(teamMembers.studentId, [...change.remove, ...change.add])));
    if (known.length !== change.remove.length) throw new UserError("Your team has changed in the meantime. Reload the page.");
    await save(tx, team, "members", change, userId);
  });
}

export async function askForCompany(placement: Placement, userId: string) {
  const team = await requireApproved(userId);
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, team.semesterId);
    await save(tx, team, "company", await readPlacement(tx, placement), userId);
  });
}

type Tx = Parameters<typeof requireEditable>[0];

async function save(tx: Tx, team: typeof teams.$inferSelect, kind: "members" | "company", details: object, userId: string) {
  // The team row makes two requests at the same moment wait for each other.
  const locked = await lockTeam(tx, team.semesterId, team.id);
  if (locked.status !== "approved") throw new UserError("Your team is not approved any more. Reload the page.");
  await tx
    .delete(changeRequests)
    .where(and(eq(changeRequests.teamId, team.id), eq(changeRequests.kind, kind), eq(changeRequests.status, "open")));
  await tx.insert(changeRequests).values({ teamId: team.id, kind, details });
  await logActivity(tx, "Asked for a change", userId, { semesterId: team.semesterId, teamId: team.id, detail: labels[kind] });
}

/** Newest first. The caller has checked that the viewer may see this team. */
export async function listRequests(teamId: string) {
  const rows = await getDb()
    .select()
    .from(changeRequests)
    .where(eq(changeRequests.teamId, teamId))
    .orderBy(desc(changeRequests.createdAt));
  const changes = rows.flatMap((row) => (row.kind === "members" ? [memberChangeSchema.parse(row.details)] : []));
  const ids = changes.flatMap(({ add, remove }) => [...add, ...remove]);
  const people = ids.length > 0 ? await getDb().select().from(students).where(inArray(students.id, ids)) : [];
  const names = (list: string[]) =>
    list.map((id) => people.find((person) => person.id === id)).map((person) => (person ? `${person.studentId} ${person.name}` : "Removed student"));

  return rows.map(({ details, kind, ...row }) => {
    if (kind === "company") return { ...row, kind, company: savedPlacement.parse(details) };
    const change = memberChangeSchema.parse(details);
    return { ...row, kind, add: names(change.add), remove: names(change.remove) };
  });
}
export type ChangeRequest = Awaited<ReturnType<typeof listRequests>>[number];

export async function approveRequest(semesterId: string, teamId: string, requestId: string, companyVerified: boolean, userId: string) {
  const kind = await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId, "update");
      const team = await lockTeam(tx, semesterId, teamId);
      if (team.status !== "approved") throw new UserError("Approve the team first.");
      const request = await close(tx, teamId, requestId, { status: "approved" });
      if (request.kind === "members") {
        const { add, remove } = memberChangeSchema.parse(request.details);
        if (remove.includes(team.leaderStudentId)) throw new UserError("One of these students leads the team now. Refuse the request.");
        if (add.length > 0) {
          await checkMembers(tx, semesterId, add);
          await tx.insert(studentLocks).values(add.map((studentId) => ({ semesterId, studentId, teamId })));
          await tx.insert(teamMembers).values(add.map((studentId) => ({ studentId, teamId })));
        }
        if (remove.length > 0) {
          await tx.delete(studentLocks).where(and(eq(studentLocks.teamId, teamId), inArray(studentLocks.studentId, remove)));
          await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), inArray(teamMembers.studentId, remove)));
        }
      } else {
        // The old company stays as history.
        await tx.update(teamPlacements).set({ isActive: false }).where(and(eq(teamPlacements.teamId, teamId), teamPlacements.isActive));
        await tx.insert(teamPlacements).values({ teamId, ...savedPlacement.parse(request.details) });
        await tx.update(teams).set({ filedAt: null }).where(eq(teams.id, teamId));
        if (companyVerified) await markVerified(tx, semesterId, teamId, userId);
      }
      await logActivity(tx, "Approved a change", userId, { semesterId, teamId, detail: labels[request.kind] });
      return request.kind;
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError("One of these students was assigned in the meantime. Reload the page.");
      throw error;
    });
  if (kind === "company") await tryToFile(teamId);
}

export async function refuseRequest(semesterId: string, teamId: string, requestId: string, answer: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await lockTeam(tx, semesterId, teamId);
    const { kind } = await close(tx, teamId, requestId, { status: "refused", answer });
    await logActivity(tx, "Refused a change", userId, { semesterId, teamId, detail: labels[kind] });
  });
}

/** Only an open request can be answered, so a double click does nothing. */
async function close(tx: Tx, teamId: string, requestId: string, answer: { status: "approved" | "refused"; answer?: string }) {
  const [request] = await tx
    .update(changeRequests)
    .set({ ...answer, decidedAt: sql`now()` })
    .where(and(eq(changeRequests.id, requestId), eq(changeRequests.teamId, teamId), eq(changeRequests.status, "open")))
    .returning();
  if (!request) throw new UserError("This request was already answered or replaced by a newer one. Reload the page.");
  return request;
}
