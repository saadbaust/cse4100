import "server-only";
import { and, eq, like, or } from "drizzle-orm";
import { cleanName } from "@/lib/files";
import { getDb } from "@/server/db";
import { driveFolders } from "@/server/db/schema";
import { createFolder, driveAccountId, DriveError, moveToTrash, newDriveId, readDetails } from "@/server/google/drive";
import type { Semester } from "./semesters";
import { groupName, NO_COMPANY } from "@/lib/groups";

const exists = async (id: string) => (await readDetails(id))?.trashed === false;

/**
 * Finds or makes a folder. The ID is saved before the folder is made, so two
 * requests at the same moment, or a failure in between, can't make it twice.
 * A folder that someone deleted in Drive is replaced.
 */
export async function ensureFolder(key: string, name: string, parentId: string | null): Promise<string> {
  const db = getDb();
  const accountId = await driveAccountId();
  const place = and(eq(driveFolders.accountId, accountId), eq(driveFolders.key, key));
  for (let attempt = 0; attempt < 3; attempt++) {
    let [row] = await db.select().from(driveFolders).where(place);
    if (row && (await exists(row.driveId))) return row.driveId;
    if (!row) {
      await db.insert(driveFolders).values({ accountId, key, driveId: await newDriveId() }).onConflictDoNothing();
      [row] = await db.select().from(driveFolders).where(place);
    }
    const id = row!.driveId;
    try {
      await createFolder(id, cleanName(name), parentId);
      return id;
    } catch (error) {
      if (!(error instanceof DriveError && ["exists", "refused"].includes(error.reason))) throw error;
    }
    if (await exists(id)) return id;
    await db.update(driveFolders).set({ driveId: await newDriveId() }).where(and(place, eq(driveFolders.driveId, id)));
  }
  throw new DriveError("busy");
}

/** Moves a folder with everything in it to the trash, and forgets it. */
export async function trashFolder(key: string) {
  const db = getDb();
  const place = and(eq(driveFolders.accountId, await driveAccountId()), eq(driveFolders.key, key));
  const [row] = await db.select().from(driveFolders).where(place);
  if (!row) return;
  await moveToTrash(row.driveId);
  await db.delete(driveFolders).where(or(eq(driveFolders.key, key), like(driveFolders.key, `${key}:%`)));
}

type SemesterNames = Pick<Semester, "id" | "name" | "courseCode">;
const keyOf = ({ id }: SemesterNames) => `semester:${id}`;

export const ensureSemesterRoot = (semester: SemesterNames) =>
  ensureFolder(keyOf(semester), `${semester.courseCode} - ${semester.name}`, null);

/** Where photos wait until a team is approved. */
export async function ensurePendingFolder(semester: SemesterNames) {
  return ensureFolder(`${keyOf(semester)}:pending`, "_Pending", await ensureSemesterRoot(semester));
}

const PARTS = { "id-card": "ID Card", documents: "Documents", photos: "Photos" } as const;
type FiledTeam = { id: string; groupNumber: number | null; companyName: string };

export const teamFolderName = ({ groupNumber, companyName }: FiledTeam) => `${groupName(groupNumber!)} - ${companyName || NO_COMPANY}`;

export const ensureTeamRoot = async (semester: SemesterNames, team: FiledTeam) =>
  ensureFolder(`team:${team.id}`, teamFolderName(team), await ensureSemesterRoot(semester));

/** One of the folders inside the folder of a team. */
export async function ensureTeamFolder(semester: SemesterNames, team: FiledTeam, part: keyof typeof PARTS) {
  return ensureTeamPart(team.id, await ensureTeamRoot(semester, team), part);
}

export const ensureTeamPart = (teamId: string, folder: string, part: keyof typeof PARTS) => ensureFolder(`team:${teamId}:${part}`, PARTS[part], folder);
