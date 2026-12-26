import { eq, sql } from "drizzle-orm";
import { gzipSync, strFromU8, strToU8, unzipSync } from "fflate";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import { appSettings, files, googleConnections, googleCredentials, semesters, staff, users } from "@/server/db/schema";
import { findViewer, type Viewer } from "@/server/services/accounts";
import { type DatabaseCopy, exportDatabase } from "@/server/services/export";
import { openFile } from "@/server/services/files";
import { getDriveAccess } from "@/server/services/google-connections";
import { getGoogleCredentials } from "@/server/services/google-login";
import { finishFileRestore, listExpectedFiles, restoreDatabase, startFileRestore } from "@/server/services/restore";
import { useTestDatabase } from "../support/database";
import { fill, readAll } from "../support/everything";
import { drive } from "../support/fake-drive";
import "../support/fake-google";
import { client } from "../support/invented";
import { person, prepareSemester } from "../support/registration";

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let copy: DatabaseCopy;
let before: Awaited<ReturnType<typeof readAll>>;
let team: Awaited<ReturnType<typeof fill>>;
let me: Viewer;
const pack = (value: object) => gzipSync(strToU8(JSON.stringify(value)));
const origin = "https://new.example.test";

beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());

/** What the setup of a new app leaves behind: another ID for the same person, other secrets, and another Google Drive. */
async function newApp(googleId = "google-owner", email = "owner@example.test") {
  const db = getDb();
  await db.execute(sql`TRUNCATE app_settings, assets, google_connections, google_credentials, drive_folders, files, users, staff, semesters, students, companies, activity_log, rate_limits CASCADE`);
  await db.insert(appSettings).values({ appTitle: "New App", sessionSecret: "new-session", recoveryCodeHash: "new-recovery", setupCompletedAt: new Date("2027-05-01T00:00:00Z") });
  await db.insert(googleCredentials).values({ clientId: client.clientId, encryptedSecret: encryptSecret(client.clientSecret, "google-client-secret") });
  await db.insert(googleConnections).values({ purpose: "drive", accountId: "id-of-new-drive", email: "new@example.test", encryptedToken: encryptSecret("drive-refresh", "google-drive-token") });
  const [user] = await db.insert(users).values({ googleId, email, name: "Owner" }).returning();
  await db.insert(staff).values({ userId: user!.id, isSuperAdmin: true });
  drive.items.clear();
  drive.sessions.clear();
  return (await findViewer(user!.id))!;
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await prepareSemester();
  const admin = await person("owner", "super");
  await getDb().update(users).set({ googleId: "google-owner" }).where(eq(users.id, admin.userId));
  await getDb().execute(sql`TRUNCATE app_settings, assets CASCADE`);
  team = await fill(admin);
  before = await readAll(database.url);
  copy = JSON.parse(strFromU8(unzipSync((await exportDatabase(admin.userId)).data)["database.json"]!)) as DatabaseCopy;
  me = await newApp();
});

describe("the database", () => {
  it("brings back every row of every table, and keeps the login and the Drive of the new app", async () => {
    await restoreDatabase(pack(copy), me, false);
    const after = await readAll(database.url);
    const own = ["app_settings", "google_credentials", "google_connections", "rate_limits", "activity_log"];
    for (const table of Object.keys(before)) if (!own.includes(table)) expect(after[table], table).toEqual(before[table]);
    for (const row of before.activity_log!) expect(after.activity_log).toContain(row);
    expect(after.activity_log!.filter((row) => row.includes("Restored the database"))).toHaveLength(1);

    const [settings] = await getDb().select().from(appSettings);
    expect(settings).toMatchObject({ appTitle: "Invented Training", recoveryCodeHash: "new-recovery", setupCompletedAt: new Date("2027-05-01T00:00:00Z") });
    // Another key, so every login cookie from before is invalid.
    expect(settings!.sessionSecret).toMatch(/^[\w-]{43}$/);
    expect(settings!.logoId).not.toBeNull();
    expect(await getGoogleCredentials()).toMatchObject({ state: "ready", clientSecret: client.clientSecret });
    expect((await getDriveAccess()).accountId).toBe("id-of-new-drive");
    // The person of the new app is gone. The same Google account is a super admin as before.
    expect(await findViewer(me.userId)).toBeNull();
    const [again] = await getDb().select().from(users).where(eq(users.googleId, "google-owner"));
    expect(await findViewer(again!.id)).toMatchObject({ isSuperAdmin: true });
  });

  it("changes nothing when something is wrong", async () => {
    const state = async () => JSON.stringify(await readAll(database.url));
    const [first] = Object.values(copy.tables.students!.rows);
    const change = (tables: DatabaseCopy["tables"]) => pack({ ...copy, tables: { ...copy.tables, ...tables } });
    const people = copy.tables.students!;
    const wrong: [string, Uint8Array, string][] = [
      ["no zip", strToU8("hello, this is not a zip"), "not a database backup"],
      ["empty", new Uint8Array(), "not a database backup"],
      ["other data", pack({ some: "thing" }), "not a database backup"],
      ["unknown table", change({ "users; DROP TABLE teams": people }), "not a database backup"],
      ["system table", change({ schema_migrations: { columns: ["tag", "hash"], rows: [["x", "y"]] } }), "not a database backup"],
      ["short row", change({ students: { ...people, rows: [first!.slice(1)] } }), "not a database backup"],
      ["the same column twice", change({ students: { columns: people.columns.map(() => "id"), rows: people.rows } }), "not a database backup"],
      ["unknown column", change({ students: { columns: [...people.columns.slice(1), "is_super"], rows: people.rows } }), "older version"],
      ["wrong value", change({ students: { ...people, rows: [first!.map(() => "not a uuid")] } }), "not a database backup"],
      ["a row that points nowhere", change({ teams: { ...copy.tables.teams!, rows: [] } }), "not a database backup"],
      ["newer app", pack({ ...copy, migrations: [...copy.migrations, { tag: "9999_future", hash: "x" }] }), "newer version"],
    ];
    const start = await state();
    for (const [name, file, message] of wrong) {
      await expect(restoreDatabase(file, me, false), name).rejects.toThrow(message);
      expect(await state(), name).toBe(start);
    }
  });

  it("refuses to unpack a file that says it is huge", async () => {
    const bomb = pack(copy);
    new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength).setUint32(bomb.byteLength - 4, 4_000_000_000, true);
    await expect(restoreDatabase(bomb, me, false)).rejects.toThrow("not a database backup");
  });

  it("replaces an app that has data only after the confirmation, also a locked semester", async () => {
    await getDb().insert(semesters).values({ name: "Newer semester", courseCode: "X 1", archivedAt: new Date() });
    await expect(restoreDatabase(pack(copy), me, false)).rejects.toThrow("Read the warning again");
    expect((await getDb().select().from(semesters)).map(({ name }) => name)).toEqual(["Newer semester"]);
    await restoreDatabase(pack(copy), me, true);
    expect((await getDb().select().from(semesters)).map(({ name }) => name)).toEqual(["Invented"]);

    // Later, in the same app: a change after the backup is undone, and the person stays the same.
    const [own] = await getDb().select().from(users).where(eq(users.googleId, "google-owner"));
    const same = (await findViewer(own!.id))!;
    await getDb().update(semesters).set({ name: "Changed later" });
    await restoreDatabase(pack(copy), same, true);
    expect((await readAll(database.url)).semesters).toEqual(before.semesters);
    expect(await findViewer(own!.id)).toMatchObject({ isSuperAdmin: true });
  });

  it("waits for somebody who is saving at that moment", async () => {
    await restoreDatabase(pack(copy), me, false);
    const [own] = await getDb().select().from(users).where(eq(users.googleId, "google-owner"));
    const same = (await findViewer(own!.id))!;
    let release = () => {};
    const saving = getDb().transaction(async (tx) => {
      await tx.update(semesters).set({ name: "Saved at the same moment" });
      await new Promise<void>((resolve) => (release = resolve));
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const restoring = restoreDatabase(pack(copy), same, true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await Promise.all([saving, restoring]);
    expect((await getDb().select().from(semesters)).map(({ name }) => name)).toEqual(["Invented"]);
  });

  it("does not lock out the person who restores", async () => {
    const stranger = await newApp("google-other", "other@example.test");
    await expect(restoreDatabase(pack(copy), stranger, false)).rejects.toThrow("not a super admin in this backup. Do the setup with one of these accounts: owner@example.test.");
    // The same address with another Google account is another person.
    const copied = await newApp("google-other", "owner@example.test");
    await expect(restoreDatabase(pack(copy), copied, false)).rejects.toThrow("not a super admin in this backup");
    const teacher = await newApp();
    await getDb().update(staff).set({ isSuperAdmin: false, isAdmin: true });
    await expect(restoreDatabase(pack(copy), teacher, false)).rejects.toThrow("Only a super admin");
  });
});

describe("the files", () => {
  const PNG = async () => {
    const [card] = await getDb().select().from(files).where(eq(files.teamId, team.id));
    return { card: card!, content: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(card!.size - 8, 7)]) };
  };
  async function send(id: string, content: Buffer) {
    const started = await startFileRestore(id, origin);
    if (started.there) throw new Error("It is there");
    await fetch(started.uploadUrl, { method: "PUT", body: new Uint8Array(content) });
    return started.driveId;
  }

  it("puts a missing file into the new Drive, into the folder of its group, and only once", async () => {
    await restoreDatabase(pack(copy), me, false);
    const { card, content } = await PNG();
    expect((await listExpectedFiles()).map(({ id }) => id)).toEqual([card.id]);
    await expect(openFile(card)).rejects.toThrow("another Google account");

    const driveId = await send(card.id, content);
    const [own] = await getDb().select().from(users).where(eq(users.googleId, "google-owner"));
    await finishFileRestore(card.id, driveId, own!.id);
    await finishFileRestore(card.id, driveId, own!.id);
    const { card: now } = await PNG();
    expect(now).toMatchObject({ driveId, accountId: "id-of-new-drive", name: card.name, checkedAt: card.checkedAt });
    expect(Buffer.from(await new Response(await openFile(now)).arrayBuffer()).equals(content)).toBe(true);
    const path = (id: string): string => {
      const item = drive.items.get(id)!;
      return item.parents[0] === "root" ? item.name : `${path(item.parents[0]!)}/${item.name}`;
    };
    expect(path(driveId)).toBe(`XYZ 1234 - Invented/Group 01 - Invented Company/ID Card/${card.name}`);
    expect(await startFileRestore(card.id, origin)).toEqual({ there: true });

    // Somebody deletes it in Drive. It can be put back again.
    drive.items.get(driveId)!.trashed = true;
    expect(await startFileRestore(card.id, origin)).toMatchObject({ there: false });
  });

  it("does not take another file, or one that did not arrive", async () => {
    await restoreDatabase(pack(copy), me, false);
    const { card, content } = await PNG();
    const [own] = await getDb().select().from(users).where(eq(users.googleId, "google-owner"));
    const started = await startFileRestore(card.id, origin);
    if (started.there) throw new Error("It is there");
    await expect(finishFileRestore(card.id, started.driveId, own!.id)).rejects.toThrow("did not arrive");
    for (const wrong of [Buffer.alloc(card.size, 1), content.subarray(0, -1)]) {
      const driveId = await send(card.id, wrong);
      await expect(finishFileRestore(card.id, driveId, own!.id)).rejects.toThrow("not the PNG file");
      expect(drive.items.has(driveId)).toBe(false);
    }
    expect((await PNG()).card.driveId).toBe(card.driveId);
    await expect(startFileRestore(crypto.randomUUID(), origin)).rejects.toThrow("does not belong to a team");
  });
});
