import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, isNotNull, isNull, like, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { sameCode, simplifyCode } from "@/lib/course-code";
import { fromDhakaInput } from "@/lib/dates";
import { semesterAddress } from "@/lib/semester-address";
import { getDb, type Transaction } from "@/server/db";
import { courseAccess, driveFolders, files, importantDates, semesterCompanies, semesters, semesterTeachers, staff, studentLocks, students, teams, users } from "@/server/db/schema";
import type { Viewer } from "./accounts";
import { logActivity } from "./activity";
import { trashFolder } from "./drive-folders";
import { isDuplicate, UserError } from "./errors";
import { isDriveReady } from "./google-connections";
import { lockSettings } from "./setup";

export type Semester = typeof semesters.$inferSelect;

const optionalDate = z
  .string()
  .transform((text, context) => {
    if (!text) return null;
    const date = fromDhakaInput(text);
    if (!date) context.addIssue({ code: "custom", message: "One of the dates is not complete." });
    return date;
  });

export const semesterSchema = z
  .object({
    name: z.string().trim().min(2, "Enter the semester name.").max(60, "The semester name is too long."),
    courseCode: z
      .string()
      .trim()
      .max(40, "The code is too long.")
      .refine((code) => simplifyCode(code).length >= 3, "The code needs at least 3 letters or digits."),
    registrationOpensAt: optionalDate,
    registrationClosesAt: optionalDate,
    documentsDueAt: optionalDate,
    registrationSwitch: z.enum(["by-date", "open", "closed"]),
    registrationsPerHour: z.coerce
      .number("Enter the number of registrations per hour.")
      .int("Enter a whole number of registrations per hour.")
      .min(1, "Allow at least 1 registration per hour.")
      .max(1000, "Allow at most 1000 registrations per hour."),
  })
  .refine(
    ({ registrationOpensAt: opens, registrationClosesAt: closes }) => !opens || !closes || closes > opens,
    "Registration must close after it opens.",
  );
export type SemesterValues = z.output<typeof semesterSchema>;

export type RegistrationState = { open: boolean; label: string };

/** Registration needs a place for the ID card photos, so it stays closed until Google Drive is connected. */
export function registrationState(semester: Semester, driveReady: boolean, now = new Date()): RegistrationState {
  const planned = plannedState(semester, now);
  return planned.open && !driveReady ? NOT_YET : planned;
}

const NOT_YET = { open: false, label: "Registration is not open yet" };

function plannedState(semester: Semester, now: Date): RegistrationState {
  const closed = { open: false, label: "Registration is closed" };
  if (semester.archivedAt || semester.registrationSwitch === "closed") return closed;
  if (semester.registrationSwitch === "by-date") {
    const { registrationOpensAt: opens, registrationClosesAt: closes } = semester;
    if (!opens || now < opens) return NOT_YET;
    if (closes && now >= closes) return closed;
  }
  if (semester.registrationPausedAt) return { open: false, label: "Registration is paused" };
  return { open: true, label: "Registration is open" };
}

/** Admins see every semester. Teachers see only the ones assigned to them. */
function visibleTo(viewer: Viewer) {
  if (!viewer.isStaff) return sql`false`;
  if (viewer.isAdmin) return undefined;
  return sql`EXISTS (SELECT 1 FROM ${semesterTeachers} WHERE ${semesterTeachers.semesterId} = ${semesters.id} AND ${semesterTeachers.userId} = ${viewer.userId})`;
}

export async function listSemesters(viewer: Viewer) {
  return getDb().select().from(semesters).where(visibleTo(viewer)).orderBy(desc(semesters.createdAt));
}

/** Takes the short address, such as "winter-2027", or the ID. */
export const findSemester = cache(async (viewer: Viewer, address: string): Promise<Semester | null> => {
  if (z.uuid().safeParse(address).success) {
    const [row] = await getDb()
      .select()
      .from(semesters)
      .where(and(eq(semesters.id, address), visibleTo(viewer)));
    return row ?? null;
  }
  return (await listSemesters(viewer)).find((semester) => semesterAddress(semester) === address.toLowerCase()) ?? null;
});

/** Two names such as "Winter 2027" and "Winter-2027" would lead to the same address. Call it only after lockSettings. */
async function requireFreeAddress(tx: Transaction, name: string, ownId?: string) {
  const short = (text: string) => semesterAddress({ id: "", name: text });
  const others = await tx.select({ name: semesters.name }).from(semesters).where(ownId ? ne(semesters.id, ownId) : undefined);
  if (short(name) && others.some((other) => short(other.name) === short(name))) {
    throw new UserError("Another semester already has this name, or nearly the same one.");
  }
}

/**
 * Every change inside a semester calls this first. The lock stops the semester
 * from being locked while the change is being saved. With "update", changes wait for
 * each other. That is needed to assign students and to change the semester itself.
 */
export async function requireEditable(tx: Transaction, semesterId: string, lock: "share" | "update" = "share") {
  const [row] = await tx.select().from(semesters).where(eq(semesters.id, semesterId)).for(lock);
  if (!row) throw new UserError("This semester does not exist any more.");
  if (row.archivedAt) throw new UserError("This semester is locked, so it can't be changed.");
  return row;
}

const nameTaken = (error: unknown): never => {
  if (isDuplicate(error)) throw new UserError("Another semester already has this name.");
  throw error;
};

/** The settings of the newest semester are the starting point for the next one. */
export async function suggestedSettings(): Promise<Pick<Semester, "courseCode" | "registrationsPerHour">> {
  const [last] = await getDb().select().from(semesters).orderBy(desc(semesters.createdAt)).limit(1);
  return { courseCode: last?.courseCode ?? "", registrationsPerHour: last?.registrationsPerHour ?? 100 };
}

export async function createSemester(values: SemesterValues, userId: string): Promise<string> {
  return getDb()
    .transaction(async (tx) => {
      await lockSettings(tx);
      await requireFreeAddress(tx, values.name);
      const [last] = await tx
        .select({ emailSubject: semesters.emailSubject, emailBody: semesters.emailBody })
        .from(semesters)
        .orderBy(desc(semesters.createdAt))
        .limit(1);
      const [row] = await tx
        .insert(semesters)
        .values({ ...values, emailSubject: last?.emailSubject, emailBody: last?.emailBody })
        .returning({ id: semesters.id });
      await logActivity(tx, "Created a semester", userId, { semesterId: row!.id, detail: values.name });
      return row!.id;
    })
    .catch(nameTaken);
}

export async function updateSemester(id: string, values: SemesterValues, userId: string) {
  await getDb()
    .transaction(async (tx) => {
      await lockSettings(tx);
      const before = await requireEditable(tx, id, "update");
      await requireFreeAddress(tx, values.name, id);
      await tx.update(semesters).set(values).where(eq(semesters.id, id));
      // A code is often changed because strangers know it, so everyone has to enter the new one.
      if (!sameCode(before.courseCode, values.courseCode)) {
        await tx.delete(courseAccess).where(eq(courseAccess.semesterId, id));
      }
      await logActivity(tx, "Changed the semester settings", userId, { semesterId: id });
    })
    .catch(nameTaken);
}

/** A locked semester can be read and searched, but nothing in it can be changed. */
export async function setLocked(id: string, locked: boolean, userId: string) {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(semesters)
      .set({ archivedAt: locked ? new Date() : null })
      .where(and(eq(semesters.id, id), locked ? isNull(semesters.archivedAt) : isNotNull(semesters.archivedAt)))
      .returning({ id: semesters.id });
    if (row) await logActivity(tx, locked ? "Locked a semester" : "Unlocked a semester", userId, { semesterId: id });
  });
}

/** Deletes a locked semester with its students and teams. Its Drive folder goes to the trash first, so nothing is left behind. */
export async function deleteSemester(id: string, typedName: string, userId: string) {
  const [semester] = await getDb().select().from(semesters).where(eq(semesters.id, id));
  if (!semester) throw new UserError("This semester was already deleted.");
  if (!semester.archivedAt) throw new UserError("Lock the semester first.");
  if (typedName.trim() !== semester.name) throw new UserError(`Type the name exactly: ${semester.name}`);
  const teamIds = await getDb().select({ id: teams.id }).from(teams).where(eq(teams.semesterId, id));
  if (await isDriveReady()) await trashFolder(`semester:${id}`);
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(semesters).where(eq(semesters.id, id)).for("update");
    if (!row?.archivedAt) throw new UserError("This semester has changed in the meantime. Reload the page.");
    await tx.delete(files).where(eq(files.semesterId, id));
    await tx.delete(studentLocks).where(eq(studentLocks.semesterId, id));
    await tx.delete(teams).where(eq(teams.semesterId, id));
    await tx.delete(students).where(eq(students.semesterId, id));
    await tx.delete(courseAccess).where(eq(courseAccess.semesterId, id));
    // Its folder is in the trash together with the folders of its teams.
    for (const team of teamIds) await tx.delete(driveFolders).where(like(driveFolders.key, `team:${team.id}%`));
    await tx.delete(semesters).where(eq(semesters.id, id));
    await logActivity(tx, "Deleted a semester", userId, { detail: row.name });
  });
}

export async function resumeRegistration(id: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, id, "update");
    const [row] = await tx
      .update(semesters)
      .set({ registrationPausedAt: null, registrationResumedAt: new Date() })
      .where(and(eq(semesters.id, id), isNotNull(semesters.registrationPausedAt)))
      .returning({ id: semesters.id });
    if (row) await logActivity(tx, "Resumed registration", userId, { semesterId: id });
  });
}

export const importantDateSchema = z.object({
  label: z.string().trim().min(2, "Describe the date.").max(80, "The description is too long."),
  at: optionalDate.refine((date) => date !== null, "Choose the date and time."),
});

export async function listImportantDates(semesterId: string) {
  return getDb()
    .select()
    .from(importantDates)
    .where(eq(importantDates.semesterId, semesterId))
    .orderBy(asc(importantDates.at));
}

export async function addImportantDate(semesterId: string, values: z.output<typeof importantDateSchema>, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await tx.insert(importantDates).values({ semesterId, label: values.label, at: values.at! });
    await logActivity(tx, "Added an important date", userId, { semesterId, detail: values.label });
  });
}

export async function removeImportantDate(semesterId: string, id: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    const [row] = await tx
      .delete(importantDates)
      .where(and(eq(importantDates.id, id), eq(importantDates.semesterId, semesterId)))
      .returning();
    if (row) await logActivity(tx, "Removed an important date", userId, { semesterId, detail: row.label });
  });
}

/** What everyone may see on the home page. It must never include the course code. */
export async function getPublicSemester(now = new Date()) {
  const driveReady = await isDriveReady();
  const active = await getDb()
    .select()
    .from(semesters)
    .where(sql`${semesters.archivedAt} IS NULL`)
    .orderBy(desc(semesters.createdAt));
  // A new semester may be prepared while the last one is still open.
  const semester = active.find((row) => registrationState(row, driveReady, now).open) ?? active[0];
  return semester ? describeSemester(semester, now) : null;
}

/** Contacts and dates for the people who take part. It must never include the course code. */
export async function describeSemester(semester: Semester, now = new Date()) {
  const driveReady = await isDriveReady();
  const [dates, full, teachers] = await Promise.all([
    listImportantDates(semester.id),
    getDb()
      .select({ name: semesterCompanies.name })
      .from(semesterCompanies)
      .where(and(eq(semesterCompanies.semesterId, semester.id), semesterCompanies.isFull))
      .orderBy(asc(semesterCompanies.name)),
    getDb()
      .select({
        name: sql<string>`coalesce(${staff.displayName}, ${users.name})`,
        designation: staff.designation,
        email: users.email,
        phone: sql<string | null>`CASE WHEN ${staff.showPhone} THEN ${staff.phone} END`,
      })
      .from(semesterTeachers)
      .innerJoin(staff, eq(staff.userId, semesterTeachers.userId))
      .innerJoin(users, eq(users.id, staff.userId))
      .where(eq(semesterTeachers.semesterId, semester.id))
      .orderBy(asc(staff.createdAt)),
  ]);

  const { registrationOpensAt, registrationClosesAt, documentsDueAt } = semester;
  const allDates = [
    { label: "Registration opens", at: registrationOpensAt },
    { label: "Registration closes", at: registrationClosesAt },
    { label: "Documents due", at: documentsDueAt },
    ...dates.map(({ label, at }) => ({ label, at })),
  ].flatMap(({ label, at }) => (at ? [{ label, at }] : []));

  return {
    name: semester.name,
    registration: registrationState(semester, driveReady, now),
    opensAt: registrationOpensAt,
    closesAt: registrationClosesAt,
    dates: allDates.sort((a, b) => a.at.getTime() - b.at.getTime()),
    teachers,
    /** Shown to signed-in leaders on every page. */
    fullCompanies: full.map(({ name }) => name),
  };
}
