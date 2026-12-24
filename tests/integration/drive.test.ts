import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import { files, googleConnections, googleCredentials, semesters, staff, users } from "@/server/db/schema";
import { encryptSecret } from "@/server/crypto/vault";
import { findViewer, type Viewer } from "@/server/services/accounts";
import { ensurePendingFolder, ensureSemesterRoot } from "@/server/services/drive-folders";
import { cancelUpload, finishUpload, findFile, startUpload, uploadSchema } from "@/server/services/files";
import { getDriveConnection, saveDriveConnection } from "@/server/services/google-connections";
import { useTestDatabase } from "../support/database";
import { drive } from "../support/fake-drive";
import { client } from "../support/invented";
import "../support/fake-google";

type Names = Parameters<typeof ensureSemesterRoot>[0];
const ensureSemesterFolders = async (semester: Names) => {
  const pending = await ensurePendingFolder(semester);
  return { pending, root: await ensureSemesterRoot(semester) };
};

const ORIGIN = "https://app.example.test";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
let database: Awaited<ReturnType<typeof useTestDatabase>>;
let owner: Viewer;
let semester: typeof semesters.$inferSelect;

beforeAll(async () => {
  database = await useTestDatabase();
});
afterAll(async () => database.drop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const db = getDb();
  await db.execute(sql`TRUNCATE google_connections, google_credentials, drive_folders, files, users, staff, semesters, activity_log, rate_limits CASCADE`);
  await db.insert(googleCredentials).values({ clientId: client.clientId, encryptedSecret: encryptSecret(client.clientSecret, "google-client-secret") });
  const [user] = await db.insert(users).values({ email: "owner@example.test", name: "Invented Owner" }).returning();
  await db.insert(staff).values({ userId: user!.id, isSuperAdmin: true });
  owner = (await findViewer(user!.id))!;
  [semester] = (await db.insert(semesters).values({ name: "Winter / 2031", courseCode: "XYZ 1234" }).returning()) as [typeof semester];
  drive.items.clear();
  drive.sessions.clear();
  Object.assign(drive, { revoked: false, failures: [], requests: [], email: "drive@example.test" });
  await saveDriveConnection("drive-code", ORIGIN, owner.userId);
});

const names = () => [...drive.items.values()].map(({ name }) => name).sort();

async function start(content = PNG, type = "image/png", name = "photo.png") {
  const { pending } = await ensureSemesterFolders(semester);
  const upload = uploadSchema.parse({ name, type, size: content.length });
  const target = { kind: "test" as const, semesterId: semester.id, folderId: pending, userId: owner.userId, origin: ORIGIN };
  return startUpload(upload, target);
}
const send = (address: string, body: Buffer) => fetch(address, { method: "PUT", body: new Uint8Array(body) });

describe("connection", () => {
  it("keeps the permission encrypted and records who connected", async () => {
    const [row] = await getDb().select().from(googleConnections);
    expect(row!.email).toBe("drive@example.test");
    expect(row!.encryptedToken).not.toContain("drive-refresh");
    expect(await getDriveConnection()).toMatchObject({ state: "ready" });
  });

  it("notices when the permission was taken away, and works again after connecting", async () => {
    drive.revoked = true;
    await expect(ensureSemesterFolders(semester)).rejects.toThrow("not connected");
    expect(await getDriveConnection()).toMatchObject({ state: "broken" });
    await saveDriveConnection("drive-code", ORIGIN, owner.userId);
    await ensureSemesterFolders(semester);
    expect(await getDriveConnection()).toMatchObject({ state: "ready" });
  });
});

describe("folders", () => {
  it("makes each folder once, even for requests at the same moment", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => ensureSemesterFolders(semester)));
    expect(names()).toEqual(["XYZ 1234 - Winter 2031", "_Pending"]);
    expect(new Set(results.map(({ pending }) => pending)).size).toBe(1);
    expect(drive.items.get(results[0]!.pending)!.parents).toEqual([results[0]!.root]);
  });

  it("replaces a folder that someone deleted in Drive", async () => {
    const before = await ensureSemesterFolders(semester);
    drive.items.get(before.pending)!.trashed = true;
    const after = await ensureSemesterFolders(semester);
    expect(after.root).toBe(before.root);
    expect(after.pending).not.toBe(before.pending);
  });

  it("tries again when Google is busy, and explains a longer problem", async () => {
    drive.failures.push({ status: 503, reason: "backendError" }, { status: 403, reason: "userRateLimitExceeded" });
    await ensureSemesterFolders(semester);
    expect(names()).toHaveLength(2);
    drive.failures.push(...Array.from({ length: 9 }, () => ({ status: 503, reason: "backendError" })));
    await expect(ensureSemesterFolders(semester)).rejects.toThrow("Nothing was lost");
  });

  it("starts new folders when another account is connected", async () => {
    const first = await ensureSemesterFolders(semester);
    drive.email = "other@example.test";
    drive.items.clear();
    await saveDriveConnection("drive-code", ORIGIN, owner.userId);
    expect((await ensureSemesterFolders(semester)).root).not.toBe(first.root);
  });
});

describe("uploads", () => {
  it("accepts a real picture and prepares the address for our own site", async () => {
    const { fileId, uploadUrl } = await start(PNG, "image/png", "../a:b\u202Egnp.png");
    const response = await send(uploadUrl, PNG);
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(await findFile(owner, fileId)).toBeNull();
    expect(await finishUpload("test", fileId, owner.userId)).toMatchObject({ name: "a b gnp.png", size: PNG.length });
    expect(await findFile(owner, fileId)).toMatchObject({ id: fileId });
    expect(await findFile({ ...owner, isSuperAdmin: false, isAdmin: false }, fileId)).toBeNull();
  });

  it("deletes files that are not what they say", async () => {
    const cases: [Buffer, string][] = [
      [Buffer.from("MZ a program"), "not a real PNG"],
      [Buffer.from("%PDF-1.7 a document"), "not a real PNG"],
      [Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]), "larger than 10 MB"],
    ];
    for (const [content, message] of cases) {
      const { fileId, uploadUrl } = await start();
      await send(uploadUrl, content);
      await expect(finishUpload("test", fileId, owner.userId)).rejects.toThrow(message);
    }
    expect(names()).toEqual(["XYZ 1234 - Winter 2031", "_Pending"]);
    expect(await getDb().select().from(files)).toEqual([]);
  });

  it("refuses an upload that never arrived, and cleans up a cancelled one", async () => {
    const lost = await start();
    await expect(finishUpload("test", lost.fileId, owner.userId)).rejects.toThrow("did not arrive completely");
    const cancelled = await start();
    await send(cancelled.uploadUrl, PNG);
    await cancelUpload(cancelled.fileId, owner.userId);
    expect(names()).toHaveLength(2);
    expect(await getDb().select().from(files)).toEqual([]);
  });

  it("lets only the person who started an upload finish it, and only once", async () => {
    const { fileId, uploadUrl } = await start();
    await send(uploadUrl, PNG);
    const [other] = await getDb().insert(users).values({ email: "x@example.test", name: "X" }).returning();
    await expect(finishUpload("test", fileId, other!.id)).rejects.toThrow("not open any more");
    await cancelUpload(fileId, other!.id);
    await finishUpload("test", fileId, owner.userId);
    await expect(finishUpload("test", fileId, owner.userId)).rejects.toThrow("not open any more");
    await cancelUpload(fileId, owner.userId);
    expect(await getDb().select().from(files).where(eq(files.id, fileId))).toHaveLength(1);
  });

  it("explains a full Drive", async () => {
    await ensureSemesterFolders(semester);
    drive.failures.push(...[1, 2, 3, 4].map(() => ({ status: 403, reason: "storageQuotaExceeded" })));
    await expect(start()).rejects.toThrow("Google Drive is full");
  });

  it("limits the size, the type and the number of uploads", async () => {
    const check = (value: object) => uploadSchema.safeParse({ name: "a.png", type: "image/png", size: 5, ...value }).success;
    expect([check({}), check({ size: 0 }), check({ size: 10 * 1024 * 1024 + 1 }), check({ type: "image/svg+xml" })]).toEqual([true, false, false, false]);
    await getDb().execute(sql`INSERT INTO rate_limits (key, attempts) VALUES (${`upload:${owner.userId}`}, 60)`);
    await expect(start()).rejects.toThrow("Too many uploads");
  });

  it("never shares anything", () => {
    expect(drive.requests.filter((request) => request.includes("permissions"))).toEqual([]);
  });
});
