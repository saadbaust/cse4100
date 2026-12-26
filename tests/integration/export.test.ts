import { getTableConfig } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { hashRecoveryCode } from "@/server/crypto/recovery-code";
import { encryptSecret } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import { runMigrations } from "@/server/db/migrations";
import { activityLog, appSettings, assets, files, googleCredentials, rateLimits, semesters, students } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { getDriveAccess, getDriveConnection, saveDriveConnection } from "@/server/services/google-connections";
import { askForMembers } from "@/server/services/change-requests";
import { exportDatabase, getExportState, listExportFiles, sortedTables, writeDatabase } from "@/server/services/export";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { addFullCompany } from "@/server/services/semester-companies";
import { openFile } from "@/server/services/files";
import { getSetupState, recoverGoogleLogin } from "@/server/services/setup";
import { addNote, approveTeam, rejectTeams } from "@/server/services/teams";
import { createTestDatabase, useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { client as google } from "../support/invented";
import { form, leader, people, person, photo, prepareSemester, quickPhoto, semester } from "../support/registration";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let copy: Awaited<ReturnType<typeof createTestDatabase>>;
let admin: Viewer;
const CODE = "ABCDE-FGHJK-MNPQR-STVWX-YZ234";
const SECRET = google.clientSecret;
beforeAll(async () => {
  database = await useTestDatabase();
  copy = await createTestDatabase();
});
afterAll(async () => {
  await database.drop();
  await copy.drop();
});
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await prepareSemester();
  admin = await person("owner", "super");
});

const HARD = `O'Invented "রহিম" \\ back\nnew line; DROP TABLE teams; -- {{word}} $$ NULL`;

/** Something in nearly every table, with everything that is difficult to write into a file. */
async function fill() {
  const db = getDb();
  const [logo] = await db.insert(assets).values({ mimeType: "image/webp", width: 1, height: 1, data: Buffer.from([0, 1, 39, 92, 255]) }).returning();
  const settings = { appTitle: "Invented Training", logoId: logo!.id, sessionSecret: "session-secret-value", setupTokenHash: "setup-token-value", recoveryCodeHash: hashRecoveryCode(CODE), setupCompletedAt: new Date() };
  await db.insert(appSettings).values(settings).onConflictDoUpdate({ target: appSettings.id, set: settings });
  const values = { clientId: google.clientId, encryptedSecret: encryptSecret(SECRET, "google-client-secret") };
  await db.insert(googleCredentials).values(values).onConflictDoUpdate({ target: googleCredentials.id, set: values });
  await db.update(students).set({ name: HARD }).where(eq(students.id, people[1]!.id));
  await db.update(semesters).set({ emailBody: HARD, letterTeacherId: admin.userId, registrationOpensAt: new Date("2026-12-31T18:00:00.123Z") });
  const [a, b] = [await leader("a"), await leader("b")];
  await registerTeam(form(await photo(a), 0, [1]), a, "192.0.2.1");
  await registerTeam(form(await quickPhoto(b), 2, [3]), b, "192.0.2.2");
  const [first, second] = [(await findOwnTeam(a.userId))!.team, (await findOwnTeam(b.userId))!.team];
  await approveTeam(semester.id, first.id, { idCard: "on", noObjection: "on", companyVerified: "on", submittedAt: first.submittedAt.toISOString() }, admin);
  await rejectTeams(semester.id, { ids: [second.id], reason: HARD }, admin);
  await addNote(semester.id, first.id, HARD, admin);
  await askForMembers({ add: [people[5]!.id], remove: [] }, a.userId);
  await addFullCompany(semester.id, "Full Company", admin.userId);
  return first;
}

async function readAll(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const names = (await client.query<{ name: string }>("SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")).rows.map(({ name }) => name);
    const result: Record<string, string[]> = {};
    for (const name of names) result[name] = (await client.query<{ row: string }>(`SELECT to_jsonb(t)::text AS row FROM "${name}" t`)).rows.map(({ row }) => row).sort();
    return result;
  } finally {
    await client.end();
  }
}

it("knows every table, each one after the tables it needs", async () => {
  const names = sortedTables().map((table) => getTableConfig(table).name);
  expect([...names, "schema_migrations"].sort()).toEqual(Object.keys(await readAll(database.url)));
  for (const [first, second] of [["users", "staff"], ["staff", "semesters"], ["students", "teams"], ["teams", "files"], ["assets", "app_settings"]] as const) {
    expect(names.indexOf(first), first).toBeLessThan(names.indexOf(second));
  }
});

it("makes a file that brings back everything in an empty database, without any secret", async () => {
  const team = await fill();
  const { name, data } = await exportDatabase(admin.userId);
  expect(name).toMatch(/^Invented Training - Database \d{4}-\d\d-\d\d \d\d\.\d\d\.zip$/);
  const inside = unzipSync(data);
  expect(Object.keys(inside)).toEqual(["database.sql", "READ ME.txt"]);
  const sqlText = strFromU8(inside["database.sql"]!);
  const [saved] = await getDb().select().from(googleCredentials);
  for (const secret of [SECRET, saved!.encryptedSecret, "session-secret-value", "setup-token-value", "drive-refresh"]) expect(sqlText).not.toContain(secret);

  // The export itself is written to the history after the file is made.
  await getDb().delete(activityLog).where(eq(activityLog.action, "Downloaded the database"));
  const before = await readAll(database.url);
  const client = new pg.Client({ connectionString: copy.url });
  await client.connect();
  await client.query(sqlText);
  await expect(client.query(sqlText)).rejects.toThrow("This database is not empty");
  await client.query("ROLLBACK");
  await client.end();
  const after = await readAll(copy.url);

  const without = (rows: string[], ...names: string[]) => rows.map((row) => Object.fromEntries(Object.entries(JSON.parse(row) as object).filter(([key]) => !names.includes(key))));
  expect(before.rate_limits!.length).toBeGreaterThan(0);
  expect((await getDb().select().from(rateLimits)).length).toBeGreaterThan(0);
  expect(after.rate_limits).toEqual([]);
  for (const [table, ...columns] of [["app_settings", "session_secret", "setup_token_hash"], ["google_credentials", "encrypted_secret"], ["google_connections", "encrypted_token"]] as const) {
    expect(before[table]!.length, table).toBe(1);
    expect(without(after[table]!, ...columns), table).toEqual(without(before[table]!, ...columns));
  }
  for (const table of Object.keys(before)) {
    if (!["rate_limits", "app_settings", "google_credentials", "google_connections"].includes(table)) expect(after[table], table).toEqual(before[table]);
  }
  for (const table of ["assets", "team_members", "team_notes", "change_requests", "student_locks", "files", "full_companies", "companies"]) expect(after[table]!.length, table).toBeGreaterThan(0);
  // A newer version of the app finds nothing to repeat.
  expect(await runMigrations(copy.url, "drizzle")).toEqual([]);

  // The app starts with the copy. It asks for the recovery code and for Google Drive.
  const store = globalThis as { database?: unknown };
  const original = store.database;
  store.database = undefined;
  process.env.DATABASE_URL = copy.url;
  try {
    expect(await getSetupState()).toEqual({ google: "unreadable", hasSuperAdmin: true, hasRecoveryCode: true, completed: true });
    expect(await getDriveConnection()).toMatchObject({ state: "broken" });
    await expect(getDriveAccess()).rejects.toThrow("not connected");
    // The recovery code, and then the same Google account, are enough. The old photo opens again.
    expect(await recoverGoogleLogin(CODE, google, "http://localhost")).toMatchObject({ ok: true });
    await saveDriveConnection("drive-code", "http://localhost", admin.userId);
    const [card] = await getDb().select().from(files).where(eq(files.teamId, team.id));
    const opened = Buffer.from(await new Response(await openFile(card!)).arrayBuffer());
    expect(opened.length).toBeGreaterThan(0);
    expect(opened.equals(drive.items.get(card!.driveId)!.content)).toBe(true);

    // The advice for a lost recovery code.
    await getDb().execute("UPDATE app_settings SET recovery_code_hash = encode(sha256('MYNEWCQDE1234567890ABCDEF'), 'hex')");
    const [row] = await getDb().select().from(appSettings);
    expect(row!.recoveryCodeHash).toBe(hashRecoveryCode("MYNEW-CQDE1-23456-7890A-BCDEF"));
  } finally {
    await getDb().$client.end();
    store.database = original;
    process.env.DATABASE_URL = database.url;
  }
});

it("refuses to write a file when the database has another version than the app", async () => {
  await getDb().execute("UPDATE schema_migrations SET hash = 'x' || hash WHERE tag LIKE '0003%'");
  await expect(writeDatabase()).rejects.toThrow("same version");
  await getDb().execute("UPDATE schema_migrations SET hash = substr(hash, 2) WHERE tag LIKE '0003%'");
});

it("lists the files of all teams, each with its own place", async () => {
  const team = await fill();
  const file = { semesterId: semester.id, uploadedBy: admin.userId, accountId: "x", folderId: "x", mimeType: "image/jpeg", size: 7, checkedAt: new Date(), teamId: team.id };
  await getDb().insert(files).values([
    { ...file, kind: "photo", slot: 1, driveId: "1", name: "Group 01 - Photo 1.jpg" },
    { ...file, kind: "photo", slot: 2, driveId: "2", name: "group 01 - photo 1.JPG" },
    { ...file, kind: "marking", slot: 1, driveId: "3", name: "../bad:name?.pdf" },
    { ...file, kind: "presentation", slot: 1, driveId: "4", name: "Not finished.pdf", checkedAt: null },
    { ...file, kind: "test", driveId: "5", name: "Test.pdf" },
    { ...file, kind: "photo", slot: 3, driveId: "6", name: "No team.jpg", teamId: null },
  ]);
  const { files: list } = await listExportFiles(admin.userId);
  const paths = list.map(({ path }) => path);
  expect(paths).toHaveLength(4);
  expect(paths.every((place) => place.startsWith(`${semester.name}/Group 01/`) && !place.includes(".."))).toBe(true);
  expect(new Set(paths.map((place) => place.toLowerCase())).size).toBe(4);
  expect(list.filter(({ kind }) => kind === "id-card")).toHaveLength(1);
  expect(await getExportState()).toMatchObject({ files: 4, filesAt: expect.any(Date), databaseAt: null });
});
