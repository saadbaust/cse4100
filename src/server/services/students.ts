import "server-only";
import { and, asc, count, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Student, studentSchema } from "@/lib/student-list";
import { getDb } from "@/server/db";
import { students, teamMembers, teamPlacements, teams } from "@/server/db/schema";
import { logActivity } from "./activity";
import { isDuplicate, UserError } from "./errors";
import { requireEditable } from "./semesters";

export const studentListSchema = z
  .array(studentSchema)
  .min(1, "There are no students to save.")
  .max(2000, "The list has more than 2000 students.")
  .refine((list) => new Set(list.map((row) => row.studentId)).size === list.length, "A student ID is repeated.");

/** The special characters of a search pattern are searched for as they are. */
export const pattern = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

export const STUDENT_FILTERS = ["all", "in-team", "without"] as const;
export type StudentFilter = (typeof STUDENT_FILTERS)[number];

/** Every student with the team, for the table. An approved team comes before the ones that still wait. */
export async function listWithTeams(semesterId: string, { search = "", show = "all" as StudentFilter, byGroup = false }) {
  const text = search.trim().slice(0, 100);
  const team = getDb()
    .select({
      id: teams.id,
      status: teams.status,
      groupNumber: teams.groupNumber,
      isLeader: sql<boolean>`${teams.leaderStudentId} = ${students.id}`.as("is_leader"),
      companyName: teamPlacements.companyName,
    })
    .from(teamMembers)
    .innerJoin(teams, and(eq(teams.id, teamMembers.teamId), ne(teams.status, "rejected")))
    .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
    .where(eq(teamMembers.studentId, students.id))
    .orderBy(sql`${teams.status} = 'approved' DESC`, asc(teams.submittedAt))
    .limit(1)
    .as("team");
  return getDb()
    .select({ id: students.id, studentId: students.studentId, name: students.name, section: students.section,
      team: { id: team.id, status: team.status, groupNumber: team.groupNumber, isLeader: team.isLeader, companyName: team.companyName },
    })
    .from(students)
    .leftJoinLateral(team, sql`true`)
    .where(
      and(
        eq(students.semesterId, semesterId),
        text ? or(ilike(students.studentId, pattern(text)), ilike(students.name, pattern(text)), ilike(team.companyName, pattern(text))) : undefined,
        show === "in-team" ? isNotNull(team.id) : show === "without" ? isNull(team.id) : undefined,
      ),
    )
    .orderBy(...(byGroup ? [sql`${team.groupNumber} ASC NULLS LAST`, sql`${team.id} NULLS LAST`] : []), asc(students.studentId));
}

export async function countStudents(semesterId: string) {
  const [row] = await getDb().select({ total: count() }).from(students).where(eq(students.semesterId, semesterId));
  return row!.total;
}

export async function findStudent(semesterId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await getDb()
    .select()
    .from(students)
    .where(and(eq(students.id, id), eq(students.semesterId, semesterId)));
  return row ?? null;
}

const idTaken = (error: unknown): never => {
  if (isDuplicate(error)) throw new UserError("This student ID is already in the list.");
  throw error;
};

export async function addStudent(semesterId: string, student: Student, userId: string) {
  await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId);
      await tx.insert(students).values({ semesterId, ...student });
      await logActivity(tx, "Added a student", userId, { semesterId, detail: student.studentId });
    })
    .catch(idTaken);
}

export async function updateStudent(semesterId: string, id: string, student: Student, userId: string) {
  await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, semesterId);
      const changed = await tx
        .update(students)
        .set(student)
        .where(and(eq(students.id, id), eq(students.semesterId, semesterId)))
        .returning();
      if (changed.length === 0) throw new UserError("This student was already removed.");
      await logActivity(tx, "Changed a student", userId, { semesterId, detail: student.studentId });
    })
    .catch(idTaken);
}

export async function removeStudent(semesterId: string, id: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    const inTeam = tx.select().from(teamMembers).where(eq(teamMembers.studentId, id));
    if ((await inTeam.limit(1)).length > 0) throw new UserError("This student is named in a team, so the student can't be removed.");
    const [removed] = await tx
      .delete(students)
      .where(and(eq(students.id, id), eq(students.semesterId, semesterId)))
      .returning();
    if (removed) await logActivity(tx, "Removed a student", userId, { semesterId, detail: removed.studentId });
  });
}

export type ListComparison = { added: { studentId: string; name: string }[]; unchanged: number; changed: { studentId: string; before: string; after: string }[] };

const describeStudent = (row: { name: string; section: string | null }) =>
  row.section ? `${row.name} (${row.section})` : row.name;

/** Shows what an upload would do, without saving anything. */
export async function compareStudents(semesterId: string, list: Student[]): Promise<ListComparison> {
  const saved = await getDb()
    .select()
    .from(students)
    .where(and(eq(students.semesterId, semesterId), inArray(students.studentId, list.map((row) => row.studentId))));
  const byId = new Map(saved.map((row) => [row.studentId, row]));
  const result: ListComparison = { added: [], unchanged: 0, changed: [] };
  for (const row of list) {
    const before = byId.get(row.studentId);
    const after = { name: row.name, section: row.section ?? before?.section ?? null };
    if (!before) result.added.push({ studentId: row.studentId, name: describeStudent(after) });
    else if (before.name === after.name && before.section === after.section) result.unchanged++;
    else result.changed.push({ studentId: row.studentId, before: describeStudent(before), after: describeStudent(after) });
  }
  return result;
}

/** Adds new students and updates known ones. Students missing from the file are never removed. */
export async function saveStudentList(semesterId: string, list: Student[], userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await tx
      .insert(students)
      .values(list.map((row) => ({ semesterId, ...row })))
      .onConflictDoUpdate({
        target: [students.semesterId, students.studentId],
        set: {
          name: sql`excluded.name`,
          section: sql`coalesce(excluded.section, ${students.section})`,
          updatedAt: new Date(),
        },
        // Students who stay the same are not touched.
        setWhere: sql`${students.name} <> excluded.name OR ${students.section} IS DISTINCT FROM coalesce(excluded.section, ${students.section})`,
      });
    await logActivity(tx, "Uploaded the student list", userId, { semesterId, detail: `${list.length} students` });
  });
}
