// Fills the test database for registration and approval tests. Invented data only.
import { sql } from "drizzle-orm";
import { registrationSchema } from "@/lib/registration";
import { encryptSecret } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import { files, googleConnections, googleCredentials, semesters, staff, students, users } from "@/server/db/schema";
import { findViewer, type Viewer } from "@/server/services/accounts";
import { finishUpload } from "@/server/services/files";
import { enterCourseCode, startIdCardUpload } from "@/server/services/registration";
import { drive } from "./fake-drive";
import { client } from "./invented";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
export let semester: typeof semesters.$inferSelect;
export let people: { id: string; studentId: string }[];

/** An empty database with one open semester, 30 students and a connected Drive. */
export async function prepareSemester() {
  const db = getDb();
  await db.execute(sql`TRUNCATE google_connections, google_credentials, drive_folders, files, users, staff, semesters, students, companies, activity_log, rate_limits CASCADE`);
  await db.insert(googleCredentials).values({ clientId: client.clientId, encryptedSecret: encryptSecret(client.clientSecret, "google-client-secret") });
  await db.insert(googleConnections).values({
    purpose: "drive",
    accountId: "id-of-drive@example.test",
    email: "drive@example.test",
    encryptedToken: encryptSecret("drive-refresh", "google-drive-token"),
  });
  [semester] = (await db.insert(semesters).values({ name: "Invented", courseCode: "XYZ 1234", registrationSwitch: "open" }).returning()) as [typeof semester];
  people = await db
    .insert(students)
    .values(Array.from({ length: 30 }, (_, i) => ({ semesterId: semester.id, studentId: String(990001 + i), name: i === 0 ? "O'Invented রহিম" : `Invented Student ${i + 1}` })))
    .returning({ id: students.id, studentId: students.studentId });
  drive.items.clear();
  drive.sessions.clear();
  Object.assign(drive, { revoked: false, failures: [], requests: [], email: "drive@example.test" });
}

export async function person(name: string, role?: "super" | "teacher"): Promise<Viewer> {
  const [user] = await getDb().insert(users).values({ email: `${name}@example.test`, name }).returning();
  if (role) await getDb().insert(staff).values({ userId: user!.id, isSuperAdmin: role === "super" });
  return (await findViewer(user!.id))!;
}
export async function leader(name: string) {
  const viewer = await person(name);
  await enterCourseCode("xyz-1234", viewer.userId);
  return viewer;
}
export async function photo(viewer: Viewer) {
  const { fileId, uploadUrl } = await startIdCardUpload({ name: "a.png", type: "image/png", size: PNG.length }, viewer, "https://app.example.test");
  await fetch(uploadUrl, { method: "PUT", body: new Uint8Array(PNG) });
  await finishUpload("id-card", fileId, viewer.userId);
  return fileId;
}
/** A photo that was already checked, without the slow way through Drive. */
export async function quickPhoto(viewer: Viewer) {
  const [row] = await getDb()
    .insert(files)
    .values({
      kind: "id-card", semesterId: semester.id, uploadedBy: viewer.userId, accountId: "x", driveId: crypto.randomUUID(), folderId: "x",
      name: "x.png", mimeType: "image/png", size: 1, checkedAt: new Date(),
    })
    .returning();
  return row!.id;
}
export const form = (idCardId: string, own = 0, members: number[] = [], change: object = {}) =>
  registrationSchema.parse({
    leaderId: people[own]!.id, phone: "01000000000", memberIds: members.map((i) => people[i]!.id), canTakeMore: true, idCardId,
    company: { kind: "new", name: "Invented Company", website: "example.com", address: "Invented Road 1" },
    contactName: "Contact", contactDesignation: "HR", contactEmail: "hr@example.test", contactPhone: "01000000001",
    typeOfWork: "Work", startsOn: "2031-01-10", endsOn: "2031-01-30", ...change,
  });
