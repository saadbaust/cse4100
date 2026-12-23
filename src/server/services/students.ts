import "server-only";
import { and, asc, count, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Student, studentSchema } from "@/lib/student-list";
import { getDb } from "@/server/db";
import { students, teamMembers } from "@/server/db/schema";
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

export async function listStudents(semesterId: string, search = "") {
  const text = search.trim().slice(0, 100);
  return getDb()
    .select({ id: students.id, studentId: students.studentId, name: students.name, section: students.section })
    .from(students)
    .where(
      and(
        eq(students.semesterId, semesterId),
        text ? or(ilike(students.studentId, pattern(text)), ilike(students.name, pattern(text))) : undefined,
      ),
    )
    .orderBy(asc(students.studentId));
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

export type ListComparison = { added: number; unchanged: number; changed: { studentId: string; before: string; after: string }[] };

const describeStudent = (row: { name: string; section: string | null }) =>
  row.section ? `${row.name} (${row.section})` : row.name;

/** Shows what an upload would do, without saving anything. */
export async function compareStudents(semesterId: string, list: Student[]): Promise<ListComparison> {
  const saved = await getDb()
    .select()
    .from(students)
    .where(and(eq(students.semesterId, semesterId), inArray(students.studentId, list.map((row) => row.studentId))));
  const byId = new Map(saved.map((row) => [row.studentId, row]));
  const result: ListComparison = { added: 0, unchanged: 0, changed: [] };
  for (const row of list) {
    const before = byId.get(row.studentId);
    const after = { name: row.name, section: row.section ?? before?.section ?? null };
    if (!before) result.added++;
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
      });
    await logActivity(tx, "Uploaded the student list", userId, { semesterId, detail: `${list.length} students` });
  });
}
