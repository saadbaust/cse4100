import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { FILE_TYPES } from "@/lib/files";
import { maxBytes, TEAM_FILE_KINDS, TEAM_FILES, type TeamFileKind, teamFileName } from "@/lib/team-files";
import { getDb } from "@/server/db";
import { files } from "@/server/db/schema";
import { placeFile } from "@/server/google/drive";
import type { Viewer } from "./accounts";
import { logActivity } from "./activity";
import { ensureTeamFolder } from "./drive-folders";
import { UserError } from "./errors";
import { checkUpload, discardLater, startUpload, uploadSchema } from "./files";
import { findOwnTeam } from "./registration";
import { requireEditable } from "./semesters";
import { groupName, lockTeam } from "./teams";

const teamFileKindSchema = z.enum(["photo", "marking", "presentation"]);
const startSchema = uploadSchema.omit({ size: true }).extend({ kind: teamFileKindSchema, size: z.number().int().min(1, "The file is empty.") });

const finished = (teamId: string) => and(eq(files.teamId, teamId), ne(files.kind, "id-card"), isNotNull(files.checkedAt));

async function requireOwnTeam(userId: string) {
  const own = await findOwnTeam(userId);
  if (own?.team.status !== "approved") throw new UserError("You can upload files after your team is approved.");
  return own;
}

const tooMany = `You already have ${TEAM_FILES.photo.max} photos. Remove one first.`;

/** The lowest free number, so that the names stay 1, 2, 3 after a photo was removed. */
function freeSlot(kind: TeamFileKind, used: (number | null)[]) {
  if (TEAM_FILES[kind].max === 1) return 1;
  const slot = Array.from({ length: TEAM_FILES[kind].max }, (_, index) => index + 1).find((number) => !used.includes(number));
  if (!slot) throw new UserError(tooMany);
  return slot;
}

/** Step 1: reserves a place in the folder of the team. The browser then sends the file straight to Google. */
export async function startTeamFile(input: unknown, viewer: Viewer, origin: string) {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "This file can't be used.");
  const { kind, ...upload } = parsed.data;
  const { types, rule } = TEAM_FILES[kind];
  if (!(types as readonly string[]).includes(upload.type) || upload.size > maxBytes(kind)) throw new UserError(`This file can't be used here. ${rule}`);
  const { team, semester, placement } = await requireOwnTeam(viewer.userId);
  const saved = await getDb().select({ slot: files.slot }).from(files).where(and(finished(team.id), eq(files.kind, kind)));
  const slot = freeSlot(kind, saved.map((file) => file.slot));
  const folderId = await ensureTeamFolder(semester, { ...team, companyName: placement.companyName }, kind === "photo" ? "photos" : "documents");
  const name = teamFileName(groupName(team.groupNumber!), kind, slot, upload.type);
  return startUpload({ ...upload, name }, { kind, semesterId: semester.id, teamId: team.id, folderId, userId: viewer.userId, origin });
}

/** Step 2: the file is checked, gets its final name, and replaces the one before. */
export async function finishTeamFile(id: string, viewer: Viewer) {
  const { team } = await requireOwnTeam(viewer.userId);
  const checked = await checkUpload(id, viewer.userId, TEAM_FILE_KINDS);
  const kind = teamFileKindSchema.parse(checked.kind);
  if (checked.teamId !== team.id) throw new UserError("This upload does not belong to your team.");
  const { name, replaced } = await getDb()
    .transaction(async (tx) => {
      await requireEditable(tx, team.semesterId);
      const now = await lockTeam(tx, team.semesterId, team.id);
      if (now.status !== "approved" || now.leaderUserId !== viewer.userId) throw new UserError("Your team has changed in the meantime. Reload the page.");
      const [open] = await tx.select({ id: files.id }).from(files).where(and(eq(files.id, id), isNull(files.checkedAt)));
      // A second click arrives when the file is already saved.
      if (!open) return { name: checked.name, replaced: [] };
      const saved = await tx.select().from(files).where(and(finished(team.id), eq(files.kind, kind)));
      const old = TEAM_FILES[kind].max === 1 ? saved : [];
      if (old.length > 0) await tx.update(files).set({ checkedAt: null }).where(inArray(files.id, old.map((file) => file.id)));
      const slot = freeSlot(kind, saved.map((file) => file.slot));
      const name = teamFileName(groupName(now.groupNumber!), kind, slot, checked.mimeType);
      await tx.update(files).set({ checkedAt: new Date(), size: checked.size, slot, name }).where(eq(files.id, id));
      await logActivity(tx, "Uploaded a file", viewer.userId, { semesterId: team.semesterId, teamId: team.id, detail: name });
      return { name, replaced: old };
    })
    .catch(async (error: unknown) => {
      // Nobody would find this file any more.
      if (error instanceof UserError) await discardLater([checked]);
      throw error;
    });
  if (name !== checked.name) await placeFile(checked.driveId, name).catch(() => console.error("An uploaded file kept its first name in Google Drive."));
  await discardLater(replaced);
}

export async function removeTeamFile(id: string, viewer: Viewer) {
  const { team } = await requireOwnTeam(viewer.userId);
  const removed = await getDb().transaction(async (tx) => {
    await requireEditable(tx, team.semesterId);
    await lockTeam(tx, team.semesterId, team.id);
    const rows = await tx.update(files).set({ checkedAt: null }).where(and(finished(team.id), eq(files.id, id))).returning();
    if (rows.length === 0) throw new UserError("This file was already removed. Reload the page.");
    await logActivity(tx, "Removed a file", viewer.userId, { semesterId: team.semesterId, teamId: team.id, detail: rows[0]!.name });
    return rows;
  });
  await discardLater(removed);
}

/** The caller has checked that the viewer may see this team. */
export async function listTeamFiles(teamId: string) {
  const rows = await getDb()
    .select({ id: files.id, kind: files.kind, name: files.name, size: files.size, at: files.checkedAt })
    .from(files)
    .where(finished(teamId))
    .orderBy(asc(files.slot));
  return TEAM_FILE_KINDS.map((kind) => ({
    kind,
    files: rows.filter((row) => row.kind === kind).map(({ id, name, size, at }) => ({ id, name, size, at: at! })),
  }));
}
export type TeamFileGroup = Awaited<ReturnType<typeof listTeamFiles>>[number];

/** After a group got another number, its files get it too. */
export async function renameTeamFiles(teamId: string, groupNumber: number, accountId: string) {
  const rows = await getDb().select().from(files).where(and(finished(teamId), eq(files.accountId, accountId)));
  for (const file of rows) {
    if (!(file.mimeType in FILE_TYPES) || file.slot === null) continue;
    const name = teamFileName(groupName(groupNumber), file.kind as TeamFileKind, file.slot, file.mimeType);
    if (name === file.name) continue;
    await placeFile(file.driveId, name);
    await getDb().update(files).set({ name }).where(eq(files.id, file.id));
  }
}
