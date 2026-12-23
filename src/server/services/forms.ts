import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDay, toDhakaInput } from "@/lib/dates";
import { cleanName, realFileType } from "@/lib/files";
import { FORMS, type FormKind, type Signer } from "@/lib/forms";
import { getDb } from "@/server/db";
import { appSettings, formFiles, semesters, semesterTeachers, staff, teamPlacements, teams, users } from "@/server/db/schema";
import { fillWordFile, wordsInWordFile } from "@/server/docx";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { listMembers } from "./registration";
import { requireEditable, type Semester } from "./semesters";
import { lockSettings } from "./setup";
import { groupName } from "./teams";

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

export async function savePadMargin(semesterId: string, padTopMargin: number | null, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await tx.update(semesters).set({ padTopMargin }).where(eq(semesters.id, semesterId));
    await logActivity(tx, "Changed a printed form", userId, { semesterId, detail: "Top margin" });
  });
}

/** For the letters of one semester. */
export async function saveLetterTeacher(semesterId: string, { name, title }: Signer, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId);
    await tx.update(semesters).set({ letterTeacher: name, letterTeacherTitle: title }).where(eq(semesters.id, semesterId));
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

/** Who signs the letter. Without a typed name, it is the course teacher assigned to the semester. */
export async function getSigners(semester: Semester): Promise<{ teacher: Signer; head: Signer }> {
  const [[assigned], head] = await Promise.all([
    getDb()
      .select({ name: sql<string>`coalesce(${staff.displayName}, ${users.name})`, title: staff.designation })
      .from(semesterTeachers)
      .innerJoin(staff, eq(staff.userId, semesterTeachers.userId))
      .innerJoin(users, eq(users.id, staff.userId))
      .where(eq(semesterTeachers.semesterId, semester.id))
      .orderBy(asc(staff.createdAt))
      .limit(1),
    getHead(),
  ]);
  const { letterTeacher: name, letterTeacherTitle: title } = semester;
  return { teacher: name ? { name, title } : (assigned ?? { name: null, title: null }), head };
}

/** What still has to be entered before a letter can be printed. */
export function missingSigners({ teacher, head }: Awaited<ReturnType<typeof getSigners>>) {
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

/** The form of one approved team, ready to print. */
export async function fillTeamForm(semester: Semester, kind: "letter" | "marks", teamId: string): Promise<Download | null> {
  if (!z.uuid().safeParse(teamId).success) return null;
  const [[row], file, members, signers] = await Promise.all([
    getDb()
      .select({ groupNumber: teams.groupNumber, placement: teamPlacements })
      .from(teams)
      .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
      .where(and(eq(teams.id, teamId), eq(teams.semesterId, semester.id), eq(teams.status, "approved")))
      .orderBy(asc(teams.id)),
    readFormFile(semester.id, kind),
    listMembers(teamId),
    getSigners(semester),
  ]);
  if (!row || !file) return null;
  const usesSigners = kind === "letter" && wordsInWordFile(file.data).some((word) => /^(teacher|head)(_title)?$/.test(word));
  const missing = usesSigners ? missingSigners(signers) : [];
  // A letter with an empty signature must not be printed by accident.
  if (missing.length > 0) throw new UserError(`The letter still needs ${missing.join(", ")}. Enter it in the settings, then try again.`);
  const { placement } = row;
  const group = groupName(row.groupNumber!);
  const values = {
    date: letterDate(),
    group,
    company: placement.companyName,
    address: placement.address,
    contact: placement.contactName,
    designation: placement.contactDesignation,
    start: formatDay(placement.startsOn),
    end: formatDay(placement.endsOn),
    teacher: signers.teacher.name ?? "",
    teacher_title: signers.teacher.title ?? "",
    head: signers.head.name ?? "",
    head_title: signers.head.title ?? "",
    students: members.map(({ name, studentId }) => `${name} (ID ${studentId})`).join(", "),
  };
  const copies = kind === "marks" ? members.map(({ name, studentId }) => ({ student: name, student_id: studentId })) : undefined;
  return {
    name: cleanName(`${group} - ${FORMS[kind].title}`) + ".docx",
    mimeType: WORD,
    data: fillWordFile(file.data, { values, copies, topMargin: semester.padTopMargin }),
  };
}
