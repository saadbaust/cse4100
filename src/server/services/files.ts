import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { cleanName, FILE_TYPES, type FileType, isPowerPoint, isViewable, MAX_FILE_BYTES, realFileType } from "@/lib/files";
import { maxBytes } from "@/lib/team-files";
import { getDb } from "@/server/db";
import { files, teams } from "@/server/db/schema";
import { deleteFile, driveAccountId, newDriveId, openContent, readDetails, readPart, startUploadSession } from "@/server/google/drive";
import type { Viewer } from "./accounts";
import { UserError } from "./errors";
import { takeAttempt } from "./rate-limits";
import { findSemester } from "./semesters";

export type StoredFile = typeof files.$inferSelect;

export const uploadSchema = z.object({
  name: z.string().min(1).max(500),
  type: z.enum(Object.keys(FILE_TYPES) as [FileType], "This type of file can't be used."),
  size: z.number().int().min(1, "The file is empty.").max(MAX_FILE_BYTES, "The file is larger than 10 MB."),
});

type NewFile = { kind: StoredFile["kind"]; semesterId: string; teamId?: string; folderId: string; userId: string; origin: string };

/** Step 1: the server reserves a place. The browser then sends the file straight to Google. */
export async function startUpload(upload: { name: string; type: FileType; size: number }, target: NewFile) {
  if (!(await takeAttempt(`upload:${target.userId}`, { limit: 60, minutes: 60 }))) {
    throw new UserError("Too many uploads. Please wait an hour and try again.");
  }
  const { origin, userId, ...place } = target;
  const [accountId, driveId] = await Promise.all([driveAccountId(), newDriveId()]);
  const name = cleanName(upload.name, 120);
  const [row] = await getDb()
    .insert(files)
    .values({ ...place, uploadedBy: userId, accountId, driveId, name, mimeType: upload.type, size: upload.size })
    .returning({ id: files.id });
  const uploadUrl = await startUploadSession({
    id: driveId,
    name,
    folderId: place.folderId,
    mimeType: upload.type,
    size: upload.size,
    origin,
  });
  return { fileId: row!.id, uploadUrl };
}

const unfinished = (id: string, userId: string) =>
  and(eq(files.id, id), eq(files.uploadedBy, userId), isNull(files.checkedAt));

async function discard(file: StoredFile) {
  await deleteFile(file.driveId);
  await getDb().delete(files).where(eq(files.id, file.id));
}

const maxSize = ({ kind }: StoredFile) => (kind === "test" || kind === "id-card" ? MAX_FILE_BYTES : maxBytes(kind));

/** Looks at the content of the file itself. */
export async function hasRightType({ driveId, mimeType }: Pick<StoredFile, "driveId" | "mimeType">, size: number) {
  const start = await readPart(driveId, 0, 16);
  if (isViewable(mimeType)) return realFileType(start) === mimeType;
  const end = await readPart(driveId, Math.max(0, size - 300_000), size);
  return isPowerPoint(start, Buffer.from(end).toString("latin1"));
}

/** Step 2: what arrived in Drive is checked. Anything else than expected is deleted. The file does not count yet. */
export async function checkUpload(id: string, userId: string, kinds: StoredFile["kind"][]): Promise<StoredFile> {
  const [file] = await getDb().select().from(files).where(and(unfinished(id, userId), inArray(files.kind, kinds)));
  if (!file) throw new UserError("This upload is not open any more. Please choose the file again.");

  const details = await readDetails(file.driveId);
  let problem: string | null = null;
  if (!details || details.trashed || !details.size) problem = "The file did not arrive completely. Please upload it again.";
  else if (details.size > maxSize(file)) problem = `The file is larger than ${Math.floor(maxSize(file) / 1_000_000)} MB.`;
  else if (!details.parents.includes(file.folderId)) problem = "The file arrived in the wrong folder. Please upload it again.";
  else if (!(await hasRightType(file, details.size))) {
    problem = `This is not a real ${FILE_TYPES[file.mimeType as FileType]} file. Open it, save it again, and upload the new file.`;
  }
  if (problem) {
    await discard(file);
    throw new UserError(problem);
  }
  return { ...file, size: details!.size! };
}

/** From now on the file can be used. */
export async function finishUpload(kind: "id-card" | "test", id: string, userId: string): Promise<StoredFile> {
  const { size } = await checkUpload(id, userId, [kind]);
  const [saved] = await getDb()
    .update(files)
    .set({ checkedAt: new Date(), size })
    .where(unfinished(id, userId))
    .returning();
  if (!saved) throw new UserError("This upload is not open any more. Please choose the file again.");
  return saved;
}

/** Cleans up when the person cancels or the connection breaks. */
export async function cancelUpload(id: string, userId: string) {
  const [file] = await getDb().select().from(files).where(unfinished(id, userId));
  if (file) await discard(file);
}

/** For files that already count as unused in the database. When Drive fails, tidyUp tries again a day later. */
export async function discardLater(rows: StoredFile[]) {
  const results = await Promise.allSettled(rows.map(discard));
  const failed = results.filter(({ status }) => status === "rejected").length;
  if (failed > 0) console.error(`${failed} unused file(s) could not be deleted from Google Drive yet.`);
}

/** A leader may choose another photo before sending the form. The photos that were not used are deleted. */
export async function discardUnusedFiles(kind: StoredFile["kind"], semesterId: string, userId: string) {
  const unused = and(
    eq(files.kind, kind),
    eq(files.semesterId, semesterId),
    eq(files.uploadedBy, userId),
    isNull(files.teamId),
  );
  // From now on the file counts as unfinished, so a form sent at this moment can't use it.
  const rows = await getDb().update(files).set({ checkedAt: null }).where(unused).returning();
  await discardLater(rows);
}

export async function listTestFiles() {
  return getDb()
    .select()
    .from(files)
    .where(and(eq(files.kind, "test"), isNotNull(files.checkedAt)))
    .orderBy(desc(files.createdAt));
}

export async function deleteTestFile(id: string) {
  const [file] = await getDb().select().from(files).where(and(eq(files.id, id), eq(files.kind, "test")));
  if (file) await discard(file);
}

/** Only files this person may see. Others look as if they do not exist. */
export async function findFile(viewer: Viewer, id: string): Promise<StoredFile | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const [file] = await getDb().select().from(files).where(and(eq(files.id, id), isNotNull(files.checkedAt)));
  if (!file) return null;
  if (!(await findSemester(viewer, file.semesterId))) {
    // Leaders see only what they handed in themselves, never an ID card.
    if (file.kind === "id-card" || file.kind === "test" || !file.teamId) return null;
    const [own] = await getDb()
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, file.teamId), eq(teams.leaderUserId, viewer.userId), eq(teams.status, "approved")));
    return own ? file : null;
  }
  return file.kind !== "test" || viewer.isAdmin ? file : null;
}

export async function openFile(file: StoredFile) {
  if (file.accountId !== (await driveAccountId())) {
    throw new UserError("This file is in another Google account that was connected before.");
  }
  return openContent(file.driveId);
}
