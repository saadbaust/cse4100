import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { formatDay, toDhakaInput } from "@/lib/dates";
import { cleanName, realFileType } from "@/lib/files";
import { FORMS, type FormKind } from "@/lib/forms";
import { getDb } from "@/server/db";
import { formFiles, semesters, teamPlacements, teams } from "@/server/db/schema";
import { fillWordFile, wordsInWordFile } from "@/server/docx";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { listMembers } from "./registration";
import { requireEditable, type Semester } from "./semesters";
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
  const [[row], file, members] = await Promise.all([
    getDb()
      .select({ groupNumber: teams.groupNumber, placement: teamPlacements })
      .from(teams)
      .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
      .where(and(eq(teams.id, teamId), eq(teams.semesterId, semester.id), eq(teams.status, "approved")))
      .orderBy(asc(teams.id)),
    readFormFile(semester.id, kind),
    listMembers(teamId),
  ]);
  if (!row || !file) return null;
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
    students: members.map(({ name, studentId }) => `${name} (ID ${studentId})`).join(", "),
  };
  const copies = kind === "marks" ? members.map(({ name, studentId }) => ({ student: name, student_id: studentId })) : undefined;
  return {
    name: cleanName(`${group} - ${FORMS[kind].title}`) + ".docx",
    mimeType: WORD,
    data: fillWordFile(file.data, { values, copies, topMargin: semester.padTopMargin }),
  };
}
