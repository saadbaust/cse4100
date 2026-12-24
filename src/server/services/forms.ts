import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDay, toDhakaInput } from "@/lib/dates";
import { cleanName, realFileType } from "@/lib/files";
import { FORMS, type FormKind, type Signer } from "@/lib/forms";
import { getDb } from "@/server/db";
import { appSettings, formFiles, semesters, semesterTeachers, staff, students, teamMembers, teamPlacements, teams, users } from "@/server/db/schema";
import { fillWordFile, wordsInWordFile } from "@/server/docx";
import { convertToPdf } from "@/server/google/drive";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { requireEditable, type Semester } from "./semesters";
import { getAppIdentity } from "./settings";
import { lockSettings } from "./setup";
import { groupName } from "./teams";

const PDF = "application/pdf";
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function listFormFiles(semesterId: string) {
  return getDb()
    .select({ kind: formFiles.kind, name: formFiles.name, updatedAt: formFiles.updatedAt })
    .from(formFiles)
    .where(eq(formFiles.semesterId, semesterId));
}

export async function saveFormFile(semesterId: string, kind: FormKind, file: { name: string; data: Buffer }, userId: string) {
  const { words, needs, title } = FORMS[kind];
  const isPdf = kind === "rubrics" && realFileType(file.data) === "application/pdf";
  if (!isPdf) {
    const used = wordsInWordFile(file.data);
    const wrong = used.find((word) => !(words as readonly string[]).includes(word));
    if (wrong !== undefined) throw new UserError(`The app does not know {{${wrong}}}. Use only the words in the list.`);
    if (needs && !used.includes(needs)) throw new UserError(`The file must contain {{${needs}}}, so that the app knows where to write.`);
  }
  const values = { name: cleanName(file.name, 120), mimeType: isPdf ? "application/pdf" : WORD, data: file.data };
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await tx
      .insert(formFiles)
      .values({ semesterId, kind, ...values })
      .onConflictDoUpdate({ target: [formFiles.semesterId, formFiles.kind], set: { ...values, updatedAt: new Date() } });
    await logActivity(tx, "Changed a printed form", userId, { semesterId, detail: title });
  });
}

/** For the letters of one semester. Null means: the first course teacher assigned to it. */
export async function saveLetterTeacher(semesterId: string, personId: string | null, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    if (personId) {
      const [person] = await tx.select({ id: staff.userId }).from(staff).where(eq(staff.userId, personId));
      if (!person) throw new UserError("This person is not in the list any more. Reload the page.");
    }
    await tx.update(semesters).set({ letterTeacherId: personId, letterTeacher: null, letterTeacherTitle: null }).where(eq(semesters.id, semesterId));
    await logActivity(tx, "Changed a printed form", userId, { semesterId, detail: "Course teacher on the letter" });
  });
}

/** For the letters of all semesters. */
export async function saveHead({ name, title }: Signer, userId: string) {
  await getDb().transaction(async (tx) => {
    await lockSettings(tx);
    await tx.update(appSettings).set({ headName: name, headTitle: title });
    await logActivity(tx, "Changed the app details", userId, { detail: "Head of the department" });
  });
}

export async function getHead(): Promise<Signer> {
  const [head] = await getDb().select({ name: appSettings.headName, title: appSettings.headTitle }).from(appSettings);
  return head ?? { name: null, title: null };
}

/** Who signs the letter: the chosen teacher, or the first one assigned to the semester. The first one is also the coordinator on the mark sheets. */
export async function getSigners(semester: Semester): Promise<{ teacher: Signer; coordinator: Signer; head: Signer }> {
  const person = { name: sql<string>`coalesce(${staff.displayName}, ${users.name})`, title: staff.designation };
  const people = () => getDb().select(person).from(staff).innerJoin(users, eq(users.id, staff.userId));
  const [[chosen], [assigned], head] = await Promise.all([
    semester.letterTeacherId ? people().where(eq(staff.userId, semester.letterTeacherId)) : [],
    people()
      .innerJoin(semesterTeachers, eq(semesterTeachers.userId, staff.userId))
      .where(eq(semesterTeachers.semesterId, semester.id))
      .orderBy(asc(staff.createdAt))
      .limit(1),
    getHead(),
  ]);
  const { letterTeacher: name, letterTeacherTitle: title } = semester;
  const teacher = chosen ?? (name ? { name, title } : assigned) ?? { name: null, title: null };
  return { teacher, coordinator: assigned ?? teacher, head };
}

/** What still has to be entered before a letter can be printed. */
export function missingSigners({ teacher, head }: Pick<Awaited<ReturnType<typeof getSigners>>, "teacher" | "head">) {
  return [
    !teacher.name && "the name of the course teacher",
    !teacher.title && "the designation of the course teacher",
    !head.name && "the name of the Head",
    !head.title && "the designation of the Head",
  ].filter((text) => text !== false);
}

export type Download = { name: string; mimeType: string; data: Uint8Array };

/** The file as it was uploaded. */
export async function readFormFile(semesterId: string, kind: FormKind): Promise<Download | null> {
  const [file] = await getDb()
    .select({ name: formFiles.name, mimeType: formFiles.mimeType, data: formFiles.data })
    .from(formFiles)
    .where(and(eq(formFiles.semesterId, semesterId), eq(formFiles.kind, kind)));
  return file ?? null;
}

/** 23-12-2026, the way letters are dated. */
const letterDate = (now = new Date()) => toDhakaInput(now).slice(0, 10).split("-").reverse().join("-");

/** Something that is not entered yet can still be written by hand. */
const BLANK = "_".repeat(24);

/** One file for one approved team, or for all of them in the order of their numbers. */
export async function fillForms(semester: Semester, kind: "letter" | "marks", teamId: string): Promise<Download | null> {
  if (teamId !== "all" && !z.uuid().safeParse(teamId).success) return null;
  const isApproved = and(eq(teams.semesterId, semester.id), eq(teams.status, "approved"), teamId === "all" ? undefined : eq(teams.id, teamId));
  const db = getDb();
  const [found, file, members, signers, app] = await Promise.all([
    db
      .select({ id: teams.id, groupNumber: teams.groupNumber, placement: teamPlacements })
      .from(teams)
      .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
      .where(isApproved)
      .orderBy(asc(teams.groupNumber)),
    readFormFile(semester.id, kind),
    db
      .select({ teamId: teamMembers.teamId, name: students.name, studentId: students.studentId })
      .from(teamMembers)
      .innerJoin(students, eq(students.id, teamMembers.studentId))
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(isApproved)
      .orderBy(asc(students.studentId)),
    getSigners(semester),
    getAppIdentity(),
  ]);
  if (found.length === 0 || !file) return null;
  // A letter needs somebody to write to. The page says which groups are left out.
  const rows = kind === "letter" ? found.filter(({ placement }) => placement.companyName) : found;
  if (rows.length === 0) throw new UserError("Enter the company of this group first. It is needed for the letter.");
  const usesSigners = kind === "letter" && wordsInWordFile(file.data).some((word) => /^(teacher|head)(_title)?$/.test(word));
  const missing = usesSigners ? missingSigners(signers) : [];
  // A letter with an empty signature must not be printed by accident.
  if (missing.length > 0) throw new UserError(`The letter still needs ${missing.join(", ")}. Enter it in the settings, then try again.`);

  const common = {
    date: letterDate(),
    teacher: signers.teacher.name ?? "",
    teacher_title: signers.teacher.title ?? "",
    head: signers.head.name ?? "",
    head_title: signers.head.title ?? "",
    semester: semester.name,
    course_title: app.title,
    course_code: semester.courseCode,
    coordinator: signers.coordinator.name ?? BLANK,
    coordinator_title: signers.coordinator.title ?? BLANK,
  };
  const copies = rows.flatMap(({ id, groupNumber, placement }) => {
    const own = members.filter((member) => member.teamId === id);
    const values = {
      group: groupName(groupNumber!),
      company: placement.companyName,
      address: placement.address,
      contact: placement.contactName,
      designation: placement.contactDesignation,
      start: formatDay(placement.startsOn),
      end: formatDay(placement.endsOn),
      students: own.map(({ name, studentId }) => `${name} (ID ${studentId})`).join(", "),
    };
    return kind === "letter" ? [values] : own.map(({ name, studentId }) => ({ ...values, student: name, student_id: studentId }));
  });
  const who = teamId === "all" ? "All groups" : groupName(rows[0]!.groupNumber!);
  return {
    name: cleanName(`${who} - ${FORMS[kind].title}`) + ".docx",
    mimeType: WORD,
    data: fillWordFile(file.data, { values: { ...common, ...(rows.length === 1 ? copies[0] : {}) }, copies }),
  };
}

/** The same pages as PDF. Google makes it from the Word file in the connected Drive. */
export async function asPdf(file: Download): Promise<Download> {
  if (file.mimeType === PDF) return file;
  return { name: file.name.replace(/\.docx$/i, "") + ".pdf", mimeType: PDF, data: await convertToPdf(file.data) };
}
