import "server-only";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { and, asc, eq, getTableColumns, isNotNull, ne, sql } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { gunzipSync, strFromU8 } from "fflate";
import { z } from "zod";
import { formatDateTime } from "@/lib/dates";
import { FILE_TYPES, type FileType } from "@/lib/files";
import { getDb } from "@/server/db";
import { readMigrations } from "@/server/db/migrations";
import { appSettings, files, googleConnections, googleCredentials, rateLimits, semesters, staff, teamPlacements, teams, users } from "@/server/db/schema";
import { deleteFile, driveAccountId, newDriveId, readDetails, startUploadSession } from "@/server/google/drive";
import type { Viewer } from "./accounts";
import { logActivity } from "./activity";
import { ensurePendingFolder, ensureTeamFolder } from "./drive-folders";
import { UserError } from "./errors";
import { sortedTables } from "./export";
import { hasRightType } from "./files";
import { lockSettings } from "./setup";

// ---------- The database ----------

const WRONG_FILE = "This is not a database backup of this app, or the file is damaged. Choose the zip from “Download the database”.";
const MAX_BYTES = 150_000_000;

const copySchema = z.object({
  format: z.literal(1),
  madeAt: z.iso.datetime(),
  migrations: z.array(z.object({ tag: z.string(), hash: z.string() })).min(1),
  tables: z.record(z.string(), z.object({ columns: z.array(z.string()).min(1), rows: z.array(z.array(z.string().nullable())) })),
});

/** The app keeps its own Google login, its own Drive and its own counters. */
const KEPT: PgTable[] = [googleCredentials, googleConnections, rateLimits];

export function readCopy(packed: Uint8Array) {
  let content: unknown;
  try {
    // The last four bytes say how large the content is. A small file must not fill the memory.
    const size = new DataView(packed.buffer, packed.byteOffset, packed.byteLength).getUint32(packed.byteLength - 4, true);
    if (size > MAX_BYTES) throw new Error("Too large");
    content = JSON.parse(strFromU8(gunzipSync(packed, { out: new Uint8Array(size) })));
  } catch {
    throw new UserError(WRONG_FILE);
  }
  const copy = copySchema.safeParse(content);
  if (!copy.success) throw new UserError(WRONG_FILE);
  return copy.data;
}
type Copy = ReturnType<typeof readCopy>;

/** Only names from the code reach the database, never a name from the file. */
function matchTables({ tables }: Copy) {
  const known = sortedTables();
  const names = known.map((table) => getTableConfig(table).name);
  if (Object.keys(tables).some((name) => !names.includes(name))) throw new UserError(WRONG_FILE);
  return known.flatMap((table) => {
    const saved = tables[getTableConfig(table).name];
    if (!saved || KEPT.includes(table)) return [];
    const all = Object.values(getTableColumns(table));
    const columns = saved.columns.map((name) => all.find((column) => column.name === name));
    if (new Set(saved.columns).size !== columns.length || saved.rows.some((row) => row.length !== columns.length)) throw new UserError(WRONG_FILE);
    return [{ table, columns: columns.map((column) => column ?? null).filter((column) => column !== null), complete: columns.every(Boolean), rows: saved.rows }];
  });
}

const cell = ({ tables }: Copy, table: string, row: (string | null)[], column: string) => row[tables[table]!.columns.indexOf(column)] ?? null;

/** Nobody may lock themselves out: the person who restores must be a super admin in the copy too. */
function findSelf(copy: Copy, me: { googleId: string | null; email: string }) {
  const people = copy.tables.users?.rows ?? [];
  const supers = (copy.tables.staff?.rows ?? []).filter((row) => cell(copy, "staff", row, "is_super_admin") === "true").map((row) => cell(copy, "staff", row, "user_id"));
  const found = people.find(
    (row) =>
      supers.includes(cell(copy, "users", row, "id")) &&
      cell(copy, "users", row, "blocked_at") === null &&
      ((me.googleId && cell(copy, "users", row, "google_id") === me.googleId) || (!cell(copy, "users", row, "google_id") && cell(copy, "users", row, "email") === me.email)),
  );
  if (found) return cell(copy, "users", found, "id")!;
  const names = people.filter((row) => supers.includes(cell(copy, "users", row, "id"))).map((row) => cell(copy, "users", row, "email"));
  throw new UserError(`Your Google account is not a super admin in this backup. Do the setup with one of these accounts: ${names.join(", ") || "none"}.`);
}

/**
 * Replaces everything in the app with a copy, also locked semesters. Everything is restored, or nothing.
 * "replaces" says that the person has seen the warning. An app without a semester has nothing to lose.
 */
export async function restoreDatabase(packed: Uint8Array, viewer: Viewer, replaces: boolean) {
  const copy = readCopy(packed);
  const migrations = await readMigrations(path.join(process.cwd(), "drizzle"));
  const isKnown = ({ tag, hash }: { tag: string; hash: string }) => migrations.some((item) => item.tag === tag && item.hash === hash);
  if (!copy.migrations.every(isKnown)) throw new UserError("This backup was made by a newer version of the app. Put the newest code from GitHub on this hosting first.");
  const content = matchTables(copy);
  if (content.some(({ complete }) => !complete)) throw new UserError("This backup was made by an older version of the app that does not fit any more. Ask the developer.");

  await getDb().transaction(async (tx) => {
    const settings = await lockSettings(tx);
    const [me] = await tx
      .select({ googleId: users.googleId, email: users.email })
      .from(users)
      .innerJoin(staff, eq(staff.userId, users.id))
      .where(and(eq(users.id, viewer.userId), staff.isSuperAdmin));
    if (!me) throw new UserError("Only a super admin can restore a backup.");
    const ownId = findSelf(copy, me);
    // Nobody can register or change anything until the restore is finished. Reading still works.
    await tx.execute(sql`SET LOCAL lock_timeout = '15s'`);
    await tx.execute(sql`LOCK TABLE ${sql.join(sortedTables().filter((table) => !KEPT.includes(table)), sql`, `)} IN EXCLUSIVE MODE`).catch(() => {
      throw new UserError("Somebody is saving something at the moment. Nothing was changed. Try again in a minute.");
    });
    if (!replaces && (await tx.select({ id: semesters.id }).from(semesters).limit(1)).length > 0) {
      throw new UserError("This app has a semester now, so nothing was changed. Reload the page. Read the warning again before you confirm.");
    }

    for (const table of sortedTables().reverse()) if (!KEPT.includes(table)) await tx.delete(table);
    try {
      for (const { table, columns, rows } of content) {
        const names = sql.join(columns.map((column) => sql.identifier(column.name)), sql`, `);
        const atOnce = Math.floor(10_000 / columns.length);
        for (let start = 0; start < rows.length; start += atOnce) {
          const values = rows.slice(start, start + atOnce).map((row) => sql`(${sql.join(row.map((value) => sql`${value}`), sql`, `)})`);
          await tx.execute(sql`INSERT INTO ${table} (${names}) VALUES ${sql.join(values, sql`, `)}`);
        }
      }
    } catch (error) {
      console.error("A backup could not be restored:", error instanceof Error ? error.name : "unknown");
      throw new UserError(WRONG_FILE);
    }
    await lockSettings(tx);
    // A new key makes every login cookie invalid, so everybody signs in again. The recovery code of this app stays valid.
    const sessionSecret = randomBytes(32).toString("base64url");
    const { setupTokenHash, setupCompletedAt, recoveryCodeHash } = settings;
    await tx.update(appSettings).set({ sessionSecret, setupTokenHash, setupCompletedAt, ...(recoveryCodeHash ? { recoveryCodeHash } : {}) });
    await logActivity(tx, "Restored the database", ownId, { detail: `Backup of ${formatDateTime(new Date(copy.madeAt))}` });
  });
}

// ---------- The files ----------

/** Every file that the database expects in Drive. */
export async function listExpectedFiles() {
  return getDb()
    .select({ id: files.id, name: files.name, size: files.size })
    .from(files)
    .where(and(isNotNull(files.checkedAt), isNotNull(files.teamId), ne(files.kind, "test")))
    .orderBy(asc(files.createdAt), asc(files.id));
}

async function findExpected(id: string) {
  const [row] = await getDb()
    .select({ file: files, semester: semesters, team: { id: teams.id, groupNumber: teams.groupNumber, status: teams.status }, companyName: teamPlacements.companyName })
    .from(files)
    .innerJoin(teams, eq(teams.id, files.teamId))
    .innerJoin(semesters, eq(semesters.id, files.semesterId))
    .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
    .where(and(eq(files.id, id), isNotNull(files.checkedAt), ne(files.kind, "test")));
  if (!row) throw new UserError("This file does not belong to a team any more.");
  return row;
}
type Expected = Awaited<ReturnType<typeof findExpected>>;

const folderOf = ({ file, semester, team, companyName }: Expected) =>
  team.status !== "approved"
    ? ensurePendingFolder(semester)
    : ensureTeamFolder(semester, { ...team, companyName }, file.kind === "id-card" ? "id-card" : file.kind === "photo" ? "photos" : "documents");

/** Step 1: looks for the file in the connected Drive. Only when it is not there, the browser may send it again. */
export async function startFileRestore(id: string, origin: string): Promise<{ there: true } | { there: false; driveId: string; uploadUrl: string }> {
  const expected = await findExpected(id);
  const { file } = expected;
  if (file.accountId === (await driveAccountId())) {
    const details = await readDetails(file.driveId);
    if (details && !details.trashed && details.size === file.size) return { there: true };
  }
  const [folderId, driveId] = [await folderOf(expected), await newDriveId()];
  const uploadUrl = await startUploadSession({ id: driveId, name: file.name, folderId, mimeType: file.mimeType, size: file.size, origin });
  return { there: false, driveId, uploadUrl };
}

/** Step 2: the new file must be the same kind and size. From then on the app uses it. */
export async function finishFileRestore(id: string, driveId: string, userId: string) {
  const expected = await findExpected(id);
  const { file, semester, team } = expected;
  const [taken] = await getDb().select({ id: files.id }).from(files).where(eq(files.driveId, driveId));
  if (taken) {
    // The answer to the first try was lost.
    if (taken.id === id) return;
    throw new UserError("This file belongs to another place.");
  }
  const [folderId, details, accountId] = [await folderOf(expected), await readDetails(driveId), await driveAccountId()];
  if (!details || details.trashed || !details.parents.includes(folderId)) throw new UserError("The file did not arrive in Google Drive.");
  if (details.size !== file.size || !(await hasRightType({ driveId, mimeType: file.mimeType }, details.size))) {
    await deleteFile(driveId);
    throw new UserError(`The file in the zip is not the ${FILE_TYPES[file.mimeType as FileType] ?? ""} file that the app expects.`);
  }
  await getDb().transaction(async (tx) => {
    await tx.update(files).set({ driveId, folderId, accountId }).where(eq(files.id, id));
    await logActivity(tx, "Restored a file", userId, { semesterId: semester.id, teamId: team.id, detail: file.name });
  });
}
