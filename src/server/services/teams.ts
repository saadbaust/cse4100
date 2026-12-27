import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { isSameCompany } from "@/lib/company-name";
import { line, phone } from "@/lib/contact";
import { cleanName, FILE_TYPES, type FileType } from "@/lib/files";
import { groupName, NO_COMPANY } from "@/lib/groups";
import { replyDueBefore } from "@/lib/progress";
import type { MemberChange, Placement } from "@/lib/registration";
import { getDb, type Transaction } from "@/server/db";
import {
  activityLog,
  changeRequests,
  companies,
  files,
  semesters,
  staff,
  studentLocks,
  students,
  teamMembers,
  teamNotes,
  teamPlacements,
  teams,
  users,
} from "@/server/db/schema";
import { driveAccountId, DriveError, placeFile } from "@/server/google/drive";
import { logActivity } from "./activity";
import { ensureTeamPart, ensureTeamRoot, teamFolderName, trashFolder } from "./drive-folders";
import { isDuplicate, UserError } from "./errors";
import { discardLater, type StoredFile } from "./files";
import { checkMembers, listMembers, readPlacement } from "./registration";
import { withMain } from "./semester-companies";
import { requireEditable } from "./semesters";
import { pattern } from "./students";
import { renameTeamFiles } from "./team-files";

export type Team = typeof teams.$inferSelect;
type Actor = { userId: string };

export { groupName, NO_COMPANY };

// ---------- Reading. The page has checked that the viewer may see this semester. ----------

export const TEAM_FILTERS = ["all", "pending", "approved", "rejected", "requests", "no-reply"] as const;
export type TeamFilter = (typeof TEAM_FILTERS)[number];

const activePlacement = and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive);
const openRequest = sql<boolean>`EXISTS (SELECT 1 FROM ${changeRequests} WHERE ${changeRequests.teamId} = ${teams.id} AND ${changeRequests.status} = 'open')`;

function filterRule(filter: TeamFilter) {
  if (filter === "all") return undefined;
  if (filter === "requests") return openRequest;
  if (filter !== "no-reply") return eq(teams.status, filter);
  const { emailedAt, confirmedAt, declinedAt } = teamPlacements;
  return and(eq(teams.status, "approved"), lte(emailedAt, replyDueBefore()), isNull(confirmedAt), isNull(declinedAt));
}

/** A page and its parts can ask for the same list. It is read only once. */
export const listTeams = cache(async (semesterId: string, filter: TeamFilter = "all", search = "") => {
  const text = search.trim().slice(0, 100);
  const like = pattern(text);
  const group = /^(?:group\s*)?0*(\d{1,6})$/i.exec(text)?.[1];
  const memberMatches = sql`EXISTS (SELECT 1 FROM ${teamMembers} m JOIN ${students} s ON s.id = m.student_id WHERE m.team_id = ${teams.id} AND (s.student_id ILIKE ${like} OR s.name ILIKE ${like}))`;
  return getDb()
    .select({
      id: teams.id,
      status: teams.status,
      groupNumber: teams.groupNumber,
      submittedAt: teams.submittedAt,
      leader: { studentId: students.studentId, name: students.name },
      members: sql<number>`(SELECT count(*)::int FROM ${teamMembers} WHERE ${teamMembers.teamId} = ${teams.id})`,
      phone: teams.phone,
      canTakeMore: teams.canTakeMore,
      startsOn: teamPlacements.startsOn,
      endsOn: teamPlacements.endsOn,
      companyName: teamPlacements.companyName,
      companyVerified: sql<boolean>`${teamPlacements.verifiedAt} IS NOT NULL`,
      steps: {
        emailedAt: teamPlacements.emailedAt,
        confirmedAt: teamPlacements.confirmedAt,
        declinedAt: teamPlacements.declinedAt,
        documentsReadyAt: teamPlacements.documentsReadyAt,
        collectedAt: teamPlacements.collectedAt,
      },
      hasRequest: openRequest,
      uploaded: sql<string[]>`ARRAY(SELECT DISTINCT f.kind FROM ${files} f WHERE f.team_id = ${teams.id} AND f.kind <> 'id-card' AND f.checked_at IS NOT NULL)`,
      hasConflict: sql<boolean>`${teams.status} = 'pending' AND EXISTS (
        SELECT 1 FROM ${teamMembers} mine
        JOIN ${teamMembers} theirs ON theirs.student_id = mine.student_id AND theirs.team_id <> mine.team_id
        JOIN ${teams} other ON other.id = theirs.team_id AND other.status <> 'rejected'
        WHERE mine.team_id = ${teams.id})`,
    })
    .from(teams)
    .innerJoin(students, eq(students.id, teams.leaderStudentId))
    .innerJoin(teamPlacements, activePlacement)
    .where(
      and(
        eq(teams.semesterId, semesterId),
        filterRule(filter),
        text
          ? or(memberMatches, ilike(teamPlacements.companyName, like), group ? eq(teams.groupNumber, Number(group)) : undefined)
          : undefined,
      ),
    )
    // Teams that wait for a decision come first.
    .orderBy(sql`array_position(ARRAY['pending', 'approved', 'rejected'], ${teams.status}::text)`, asc(teams.groupNumber), asc(teams.submittedAt));
});

export async function countAssigned(semesterId: string) {
  const { rows } = await getDb().execute<{ assigned: number; pending: number; without: number }>(sql`
    SELECT count(*) FILTER (WHERE state = 2)::int AS assigned,
           count(*) FILTER (WHERE state = 1)::int AS pending,
           count(*) FILTER (WHERE state = 0)::int AS without
    FROM (
      SELECT CASE
        WHEN EXISTS (SELECT 1 FROM ${studentLocks} l WHERE l.student_id = s.id) THEN 2
        WHEN EXISTS (SELECT 1 FROM ${teamMembers} m JOIN ${teams} t ON t.id = m.team_id WHERE m.student_id = s.id AND t.status = 'pending') THEN 1
        ELSE 0 END AS state
      FROM ${students} s WHERE s.semester_id = ${semesterId}
    ) AS counted`);
  return rows[0]!;
}

/** For the list of semesters. The caller has checked that the viewer may see them. */
export async function countBySemester(ids: string[]) {
  if (ids.length === 0) return new Map<string, { students: number; approved: number; pending: number }>();
  const count = (table: SQL) => sql<number>`(SELECT count(*)::int FROM ${table})`;
  const rows = await getDb()
    .select({
      id: semesters.id,
      students: count(sql`${students} s WHERE s.semester_id = ${semesters}.id`),
      approved: count(sql`${teams} t WHERE t.semester_id = ${semesters}.id AND t.status = 'approved'`),
      pending: count(sql`${teams} t WHERE t.semester_id = ${semesters}.id AND t.status = 'pending'`),
    })
    .from(semesters)
    .where(inArray(semesters.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

export async function findTeam(semesterId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await getDb()
    .select({
      team: teams,
      placement: teamPlacements,
      login: { email: users.email, name: users.name, blockedAt: users.blockedAt },
      idCard: files.id,
    })
    .from(teams)
    .innerJoin(teamPlacements, activePlacement)
    .leftJoin(users, eq(users.id, teams.leaderUserId))
    .leftJoin(files, and(eq(files.teamId, teams.id), eq(files.kind, "id-card")))
    .where(and(eq(teams.id, id), eq(teams.semesterId, semesterId)));
  if (!row) return null;
  const { companyId, companyName } = row.placement;
  const [members, conflicts, notes, history, known] = await Promise.all([
    listMembers(id),
    listConflicts(semesterId, id),
    getDb()
      .select({ id: teamNotes.id, text: teamNotes.text, at: teamNotes.createdAt, by: users.name })
      .from(teamNotes)
      .innerJoin(users, eq(users.id, teamNotes.userId))
      .where(eq(teamNotes.teamId, id))
      .orderBy(desc(teamNotes.createdAt)),
    getDb()
      .select({ id: activityLog.id, action: activityLog.action, detail: activityLog.detail, at: activityLog.at, by: users.name })
      .from(activityLog)
      .leftJoin(users, eq(users.id, activityLog.userId))
      .where(eq(activityLog.teamId, id))
      .orderBy(desc(activityLog.at)),
    getDb()
      .select({ address: companies.address })
      .from(companies)
      .where(companyId ? eq(companies.id, companyId) : sql`lower(${companies.name}) = lower(${companyName})`),
  ]);
  const leader = members.find((member) => member.id === row.team.leaderStudentId)!;
  return { ...row, members, leader, conflicts, notes, history, knownCompany: known[0] ?? null };
}

/** Other waiting or approved teams that name the same students. */
async function listConflicts(semesterId: string, teamId: string) {
  const mine = getDb().select({ id: teamMembers.studentId }).from(teamMembers).where(eq(teamMembers.teamId, teamId));
  const rows = await getDb()
    .select({
      id: teams.id,
      status: teams.status,
      groupNumber: teams.groupNumber,
      phone: teams.phone,
      submittedAt: teams.submittedAt,
      companyName: teamPlacements.companyName,
      leader: sql<string>`(SELECT s.student_id || ' ' || s.name FROM ${students} s WHERE s.id = ${teams.leaderStudentId})`,
      student: sql<string>`${students.studentId} || ' ' || ${students.name}`,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .innerJoin(teamPlacements, activePlacement)
    .innerJoin(students, eq(students.id, teamMembers.studentId))
    .where(and(eq(teams.semesterId, semesterId), ne(teams.id, teamId), ne(teams.status, "rejected"), inArray(teamMembers.studentId, mine)))
    .orderBy(asc(teams.submittedAt), asc(students.studentId));
  return [...new Set(rows.map(({ id }) => id))].map((id) => {
    const same = rows.filter((row) => row.id === id);
    return { ...same[0]!, students: same.map(({ student }) => student) };
  });
}

// ---------- Decisions ----------

const GONE = "This team does not exist in this semester.";

/** Locks the team, so that two decisions about it wait for each other. */
export async function lockTeam(tx: Transaction, semesterId: string, id: string): Promise<Team> {
  const [team] = await tx
    .select()
    .from(teams)
    .where(and(eq(teams.id, id), eq(teams.semesterId, semesterId)))
    .for("update");
  if (!team) throw new UserError(GONE);
  return team;
}

export const approvalSchema = z.object({
  idCard: z.literal("on", "Tick that you checked the leader."),
  noObjection: z.literal("on", "Tick that the class group has no objection."),
  companyVerified: z.literal("on").optional(),
  /** When the form was sent that the admin is looking at. */
  submittedAt: z.string(),
});

/** For a team that was rejected before. Its ID card photo was deleted then, so nobody can tick that it matches. */
export const rejectedApprovalSchema = z.object({
  knowsTeam: z.literal("on", "Tick that you checked the students yourself."),
  ...approvalSchema.omit({ idCard: true }).shape,
  /** Shows that the admin knew about the rejection, and about this one. */
  rejectedAt: z.string(),
});
type Approval = (z.output<typeof approvalSchema> & { rejectedAt?: undefined }) | z.output<typeof rejectedApprovalSchema>;

async function requireUnblocked(tx: Transaction, { leaderUserId }: Team) {
  if (!leaderUserId) return;
  const [login] = await tx.select({ blockedAt: users.blockedAt }).from(users).where(eq(users.id, leaderUserId));
  if (login?.blockedAt) throw new UserError("The leader's Google account is blocked. Unblock it first.");
}

/** Approves completely or not at all. Drive comes afterwards, so a problem there never loses an approval. */
export async function approveTeam(semesterId: string, id: string, values: Approval, { userId }: Actor) {
  await getDb()
    .transaction(async (tx) => {
      // Approvals in a semester happen one after the other. The unique rules are the second protection.
      await requireEditable(tx, semesterId, "update");
      const team = await lockTeam(tx, semesterId, id);
      if (team.status === "approved") throw new UserError("This team is already approved.");
      const wasRejected = team.status === "rejected";
      const rejectedAt = wasRejected ? team.decidedAt!.toISOString() : undefined;
      if (rejectedAt !== values.rejectedAt || team.submittedAt.toISOString() !== values.submittedAt) {
        throw new UserError("This registration has changed in the meantime. Reload the page and look at it again.");
      }
      if (wasRejected) await requireUnblocked(tx, team);
      const members = await tx.select({ studentId: teamMembers.studentId }).from(teamMembers).where(eq(teamMembers.teamId, id));
      await checkMembers(tx, semesterId, members.map(({ studentId }) => studentId));
      await tx.insert(studentLocks).values(members.map(({ studentId }) => ({ semesterId, studentId, teamId: id })));

      let groupNumber = team.groupNumber;
      if (groupNumber === null) groupNumber = await nextGroupNumber(tx, semesterId);
      await tx.update(teams).set({ status: "approved", groupNumber, rejectionReason: null, decidedAt: new Date(), filedAt: null }).where(eq(teams.id, id));
      await logActivity(tx, wasRejected ? "Approved a rejected team" : "Approved a team", userId, { semesterId, teamId: id, detail: groupName(groupNumber) });
      if (values.companyVerified) await markVerified(tx, semesterId, id, userId);
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError("Another approval was faster. Reload the page and look at the conflict.");
      throw error;
    });
  await tryToFile(id);
}

/** A verified company joins the list that all semesters share. */
export async function markVerified(tx: Transaction, semesterId: string, teamId: string, userId: string) {
  const [placement] = await tx
    .select()
    .from(teamPlacements)
    .where(and(eq(teamPlacements.teamId, teamId), teamPlacements.isActive));
  if (!placement || placement.verifiedAt) return;
  if (!placement.companyName) throw new UserError("Enter the company of this group first.");
  const { companyName: name, website, address } = placement;
  let companyId = placement.companyId;
  if (!companyId) {
    await tx.insert(companies).values({ name, website, address }).onConflictDoNothing();
    const [company] = await tx.select({ id: companies.id }).from(companies).where(sql`lower(${companies.name}) = lower(${name})`);
    companyId = company!.id;
  }
  await tx.update(teamPlacements).set({ companyId, verifiedAt: new Date() }).where(eq(teamPlacements.id, placement.id));
  await logActivity(tx, "Verified a company", userId, { semesterId, teamId, detail: name });
}

export async function verifyCompany(semesterId: string, id: string, { userId }: Actor) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await lockTeam(tx, semesterId, id);
    await markVerified(tx, semesterId, id, userId);
  });
}

export const reasonSchema = line("Write a reason. The leader will read it.", 500, "The reason is too long.");
export const rejectionSchema = z.object({ ids: z.array(z.uuid()).min(1, "Choose at least one team.").max(200), reason: reasonSchema });

/** Returns the ID card photos, which must be deleted from Drive after the transaction. */
async function rejectInside(tx: Transaction, semesterId: string, ids: string[], reason: string, userId: string): Promise<StoredFile[]> {
  const rejected = await tx
    .update(teams)
    .set({ status: "rejected", rejectionReason: reason, decidedAt: new Date() })
    .where(and(eq(teams.semesterId, semesterId), inArray(teams.id, ids), eq(teams.status, "pending")))
    .returning({ id: teams.id });
  if (rejected.length === 0) return [];
  const rejectedIds = rejected.map(({ id }) => id);
  await tx.delete(changeRequests).where(and(inArray(changeRequests.teamId, rejectedIds), eq(changeRequests.status, "open")));
  for (const teamId of rejectedIds) await logActivity(tx, "Rejected a team", userId, { semesterId, teamId });
  return tx
    .update(files)
    .set({ teamId: null, checkedAt: null })
    .where(and(inArray(files.teamId, rejectedIds), eq(files.kind, "id-card")))
    .returning();
}

export async function rejectTeams(semesterId: string, { ids, reason }: z.output<typeof rejectionSchema>, { userId }: Actor) {
  const photos = await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const waiting = await tx
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.semesterId, semesterId), inArray(teams.id, ids), eq(teams.status, "pending")));
    if (waiting.length === 0) throw new UserError("This team is not waiting for approval any more. Reload the page.");
    return rejectInside(tx, semesterId, ids, reason, userId);
  });
  await discardLater(photos);
}

/** The team waits for a decision again, with the form as it was sent. The deleted ID card photo does not come back. */
export async function undoRejection(semesterId: string, id: string, { userId }: Actor) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const team = await lockTeam(tx, semesterId, id);
    if (team.status !== "rejected") throw new UserError("This team is not rejected any more. Reload the page.");
    await requireUnblocked(tx, team);
    await tx.update(teams).set({ status: "pending", rejectionReason: null, decidedAt: null }).where(eq(teams.id, id));
    await logActivity(tx, "Undid a rejection", userId, { semesterId, teamId: id });
  });
}

/** Frees the students. The team keeps its group number and its folder. */
export async function undoApproval(semesterId: string, id: string, knowsAboutEmail: boolean, { userId }: Actor) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const team = await lockTeam(tx, semesterId, id);
    if (team.status !== "approved") throw new UserError("This team is not approved.");
    const [emailed] = await tx
      .select({ id: teamPlacements.id })
      .from(teamPlacements)
      .where(and(eq(teamPlacements.teamId, id), teamPlacements.isActive, isNotNull(teamPlacements.emailedAt)));
    if (emailed && !knowsAboutEmail) throw new UserError("The company was emailed in the meantime. Reload the page and read the warning.");
    await tx.delete(studentLocks).where(eq(studentLocks.teamId, id));
    await tx.update(teams).set({ status: "pending", decidedAt: null }).where(eq(teams.id, id));
    await logActivity(tx, "Undid an approval", userId, { semesterId, teamId: id, detail: groupName(team.groupNumber!) });
  });
}

export async function setBlocked(semesterId: string, id: string, blocked: boolean, { userId }: Actor) {
  const photos = await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const team = await lockTeam(tx, semesterId, id);
    if (!team.leaderUserId) throw new UserError("This group has no Google account yet.");
    const [admin] = await tx.select({ id: staff.userId }).from(staff).where(eq(staff.userId, team.leaderUserId));
    if (admin) throw new UserError("This account belongs to a teacher, so it can't be blocked.");
    const [changed] = await tx
      .update(users)
      .set({ blockedAt: blocked ? new Date() : null })
      .where(and(eq(users.id, team.leaderUserId), blocked ? isNull(users.blockedAt) : isNotNull(users.blockedAt)))
      .returning({ email: users.email });
    if (!changed) return [];
    const action = blocked ? "Blocked a Google account" : "Unblocked a Google account";
    await logActivity(tx, action, userId, { semesterId, teamId: id, detail: changed.email });
    return blocked ? rejectInside(tx, semesterId, [id], "This Google account was blocked.", userId) : [];
  });
  await discardLater(photos);
}

export const leaderSchema = z.object({
  leaderId: z.uuid("Choose the team leader."),
  phone: phone("the leader's"),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter the complete Google account email.").max(254)),
});

/** From then on only the new Google account can open the team page. */
export async function changeLeader(semesterId: string, id: string, values: z.output<typeof leaderSchema>, { userId }: Actor) {
  await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId);
      await lockTeam(tx, semesterId, id);
      const [member] = await tx
        .select({ studentId: students.studentId, name: students.name })
        .from(teamMembers)
        .innerJoin(students, eq(students.id, teamMembers.studentId))
        .where(and(eq(teamMembers.teamId, id), eq(teamMembers.studentId, values.leaderId)));
      if (!member) throw new UserError("The leader must be a member of the team.");
      await tx.insert(users).values({ email: values.email, name: member.name }).onConflictDoNothing();
      const [account] = await tx.select().from(users).where(eq(users.email, values.email));
      if (account!.blockedAt) throw new UserError("This Google account is blocked.");
      await tx
        .update(teams)
        .set({ leaderStudentId: values.leaderId, leaderUserId: account!.id, phone: values.phone })
        .where(eq(teams.id, id));
      await logActivity(tx, "Changed the team leader", userId, { semesterId, teamId: id, detail: `${member.studentId}, ${values.email}` });
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError("This Google account already leads another team in this semester.");
      throw error;
    });
}

export const noteSchema = z.object({ text: z.string().trim().min(1, "Write the note first.").max(2000, "The note is too long.") });

export async function addNote(semesterId: string, id: string, text: string, { userId }: Actor) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await lockTeam(tx, semesterId, id);
    await tx.insert(teamNotes).values({ teamId: id, userId, text });
  });
}

// ---------- Changes by a teacher ----------

/** Adds and removes students. In an approved team they are locked, so no other team can take them. */
export async function changeMembers(tx: Transaction, team: Team, { add, remove }: MemberChange) {
  if (remove.includes(team.leaderStudentId)) throw new UserError("The team leader can't be removed. Choose another leader first.");
  const { id: teamId, semesterId } = team;
  if (add.length > 0) {
    await checkMembers(tx, semesterId, add);
    if (team.status === "approved") await tx.insert(studentLocks).values(add.map((studentId) => ({ semesterId, studentId, teamId })));
    await tx.insert(teamMembers).values(add.map((studentId) => ({ studentId, teamId })));
  }
  if (remove.length > 0) {
    await tx.delete(studentLocks).where(and(eq(studentLocks.teamId, teamId), inArray(studentLocks.studentId, remove)));
    await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), inArray(teamMembers.studentId, remove)));
  }
}

type PlacementDetails = Omit<typeof teamPlacements.$inferInsert, "id" | "teamId">;

/** The old company stays as history. A group that had none yet simply gets its first one. */
export async function replacePlacement(tx: Transaction, teamId: string, details: PlacementDetails) {
  const active = and(eq(teamPlacements.teamId, teamId), teamPlacements.isActive);
  await tx.delete(teamPlacements).where(and(active, eq(teamPlacements.companyName, "")));
  await tx.update(teamPlacements).set({ isActive: false }).where(active);
  await tx.insert(teamPlacements).values({ teamId, ...details });
  await tx.update(teams).set({ filedAt: null }).where(eq(teams.id, teamId));
}

/** The groups a student can be moved to. */
export async function listGroups(semesterId: string) {
  const rows = await getDb()
    .select({ id: teams.id, groupNumber: teams.groupNumber })
    .from(teams)
    .where(and(eq(teams.semesterId, semesterId), eq(teams.status, "approved")))
    .orderBy(asc(teams.groupNumber));
  return rows.map(({ id, groupNumber }) => ({ id, groupNumber: groupNumber! }));
}

async function nextGroupNumber(tx: Transaction, semesterId: string) {
  const [last] = await tx
    .select({ number: sql<number>`coalesce(max(${teams.groupNumber}), 0)` })
    .from(teams)
    .where(eq(teams.semesterId, semesterId));
  return last!.number + 1;
}

/**
 * Moves a student to another approved group, to a new one, or out of the group. Everything happens, or nothing.
 * The first student of a new group leads it. The company and the Google account are entered later.
 */
export async function moveStudent(semesterId: string, studentId: string, target: string | "new" | null, { userId }: Actor) {
  const created = await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId, "update");
      const [student] = await tx.select().from(students).where(and(eq(students.id, studentId), eq(students.semesterId, semesterId)));
      if (!student) throw new UserError("This student is not in the list any more. Reload the page.");
      const [now] = await tx.select().from(studentLocks).where(eq(studentLocks.studentId, studentId));
      if ((now?.teamId ?? null) === target) return null;
      if (now) {
        const from = await lockTeam(tx, semesterId, now.teamId);
        if (from.leaderStudentId === studentId) throw new UserError(`This student leads ${groupName(from.groupNumber!)}. Choose another leader there first.`);
        await changeMembers(tx, from, { add: [], remove: [studentId] });
        await logActivity(tx, "Changed a team", userId, { semesterId, teamId: from.id, detail: `${student.studentId} left ${groupName(from.groupNumber!)}` });
      }
      if (target === "new") {
        const [admin] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
        const groupNumber = await nextGroupNumber(tx, semesterId);
        const [team] = await tx
          .insert(teams)
          .values({
            semesterId, leaderStudentId: studentId, phone: "", canTakeMore: true, status: "approved", groupNumber,
            decidedAt: new Date(), submittedEmail: admin!.email,
          })
          .returning({ id: teams.id });
        const empty = { companyName: "", address: "", contactName: "", contactDesignation: "", contactEmail: "", contactPhone: "", typeOfWork: "" };
        await tx.insert(teamPlacements).values({ teamId: team!.id, ...empty });
        await tx.insert(teamMembers).values({ teamId: team!.id, studentId });
        await tx.insert(studentLocks).values({ semesterId, studentId, teamId: team!.id });
        await logActivity(tx, "Created a group", userId, { semesterId, teamId: team!.id, detail: `${groupName(groupNumber)}, ${student.studentId}` });
        return team!.id;
      }
      if (target) {
        const to = await lockTeam(tx, semesterId, target);
        if (to.status !== "approved") throw new UserError("This group is not approved any more. Reload the page.");
        await changeMembers(tx, to, { add: [studentId], remove: [] });
        await logActivity(tx, "Changed a team", userId, { semesterId, teamId: target, detail: `${student.studentId} joined ${groupName(to.groupNumber!)}` });
      }
      return null;
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError("Someone changed this student at the same moment. Reload the page.");
      throw error;
    });
  if (created) await tryToFile(created);
}

/** Corrections keep the finished steps. Another company starts from the beginning, because it has to be asked too. */
export async function editPlacement(semesterId: string, id: string, values: Placement, { userId }: Actor) {
  const approved = await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    const team = await lockTeam(tx, semesterId, id);
    const active = and(eq(teamPlacements.teamId, id), teamPlacements.isActive);
    const [before] = await tx.select().from(teamPlacements).where(active);
    const details = await withMain(tx, semesterId, readPlacement(values), "teacher");
    const same = isSameCompany(before!.companyName, details.companyName);
    const renamed = team.status === "approved" && before!.companyName !== details.companyName;
    if (same || team.status !== "approved") {
      const checked = same ? {} : { verifiedAt: null };
      await tx.update(teamPlacements).set({ ...details, companyId: same ? before!.companyId : null, ...checked }).where(active);
      if (renamed) await tx.update(teams).set({ filedAt: null }).where(eq(teams.id, id));
    } else await replacePlacement(tx, id, details);
    await logActivity(tx, "Changed a team", userId, { semesterId, teamId: id, detail: "Company" });
    return renamed;
  });
  if (approved) await tryToFile(id);
}

export const groupNumberSchema = z.object({ number: z.coerce.number("Enter the group number.").int("Enter a whole number.").min(1, "The number starts at 1.").max(9999, "The number is too large.") });

export async function changeGroupNumber(semesterId: string, id: string, groupNumber: number, { userId }: Actor) {
  await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId, "update");
      const team = await lockTeam(tx, semesterId, id);
      if (team.status !== "approved") throw new UserError("Approve the team first.");
      await tx.update(teams).set({ groupNumber, filedAt: null }).where(eq(teams.id, id));
      await logActivity(tx, "Changed a team", userId, { semesterId, teamId: id, detail: groupName(groupNumber) });
    })
    .catch((error: unknown) => {
      if (isDuplicate(error)) throw new UserError(`Another team already has ${groupName(groupNumber)}.`);
      throw error;
    });
  await tryToFile(id);
}

/** Frees the students and removes everything about the team. Its Drive folder goes to the trash. */
export async function deleteTeam(semesterId: string, id: string, { userId }: Actor) {
  const photos = await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    const team = await lockTeam(tx, semesterId, id);
    const [leader] = await tx.select({ studentId: students.studentId }).from(students).where(eq(students.id, team.leaderStudentId));
    const photo = and(eq(files.teamId, id), eq(files.kind, "id-card"));
    const rows = await tx.update(files).set({ teamId: null, checkedAt: null }).where(photo).returning();
    // The other files stay in the folder, which can be taken out of Google's trash for 30 days.
    await tx.delete(files).where(eq(files.teamId, id));
    await tx.delete(studentLocks).where(eq(studentLocks.teamId, id));
    await tx.delete(teams).where(eq(teams.id, id));
    const detail = [team.groupNumber === null ? null : groupName(team.groupNumber), leader!.studentId].filter(Boolean).join(", ");
    await logActivity(tx, "Deleted a team", userId, { semesterId, detail });
    return rows;
  });
  await discardLater(photos);
  await trashFolder(`team:${id}`).catch((error: unknown) => {
    console.error("A team folder was not moved to the trash:", error instanceof Error ? error.name : "unknown error");
  });
}

// ---------- Google Drive ----------

/** Makes or renames the team's folders and moves the ID card into them. It can be repeated safely. */
export async function fileTeam(semesterId: string, id: string) {
  const [row] = await getDb()
    .select({
      groupNumber: teams.groupNumber,
      semester: semesters,
      companyName: teamPlacements.companyName,
      studentId: students.studentId,
      studentName: students.name,
      idCard: files,
    })
    .from(teams)
    .innerJoin(semesters, eq(semesters.id, teams.semesterId))
    .innerJoin(teamPlacements, activePlacement)
    .innerJoin(students, eq(students.id, teams.leaderStudentId))
    .leftJoin(files, and(eq(files.teamId, teams.id), eq(files.kind, "id-card")))
    .where(and(eq(teams.id, id), eq(teams.semesterId, semesterId), eq(teams.status, "approved")));
  if (!row) throw new UserError(GONE);
  if (row.semester.archivedAt) throw new UserError("This semester is locked, so it can't be changed.");

  const named = { id, groupNumber: row.groupNumber, companyName: row.companyName };
  const folder = await ensureTeamRoot(row.semester, named);
  const [idCardFolder, accountId] = await Promise.all([
    ensureTeamPart(id, folder, "id-card"),
    driveAccountId(),
    ensureTeamPart(id, folder, "documents"),
    ensureTeamPart(id, folder, "photos"),
    placeFile(folder, cleanName(teamFolderName(named))),
  ]);
  await renameTeamFiles(id, row.groupNumber!, accountId);
  const { idCard } = row;
  // A photo in an account that was connected before has to stay there.
  if (idCard && idCard.folderId !== idCardFolder && idCard.accountId === accountId) {
    const type = FILE_TYPES[idCard.mimeType as FileType].toLowerCase();
    const fileName = cleanName(`${row.studentId}_${row.studentName}_IDCard`, 110) + `.${type}`;
    await placeFile(idCard.driveId, fileName, idCardFolder).catch((error: unknown) => {
      // Someone deleted the photo in Drive. The folders are still useful.
      if (!(error instanceof DriveError && error.reason === "missing")) throw error;
    });
    await getDb().update(files).set({ folderId: idCardFolder, name: fileName }).where(eq(files.id, idCard.id));
  }
  await getDb().update(teams).set({ filedAt: new Date() }).where(eq(teams.id, id));
}

/** The decision is already saved. The team page shows when the folder is still missing. */
export async function tryToFile(id: string) {
  const [team] = await getDb().select({ semesterId: teams.semesterId }).from(teams).where(eq(teams.id, id));
  try {
    await fileTeam(team!.semesterId, id);
  } catch (error) {
    console.error("A team folder was not made yet:", error instanceof Error ? error.name : "unknown error");
  }
}
