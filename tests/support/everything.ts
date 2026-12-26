// Fills a test database with something in nearly every table.
import { eq } from "drizzle-orm";
import pg from "pg";
import { hashRecoveryCode } from "@/server/crypto/recovery-code";
import { encryptSecret } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import { appSettings, assets, googleCredentials, semesters, students } from "@/server/db/schema";
import type { Viewer } from "@/server/services/accounts";
import { askForMembers } from "@/server/services/change-requests";
import { findOwnTeam, registerTeam } from "@/server/services/registration";
import { addFullCompany } from "@/server/services/semester-companies";
import { addNote, approveTeam, rejectTeams } from "@/server/services/teams";
import { client as google } from "./invented";
import { form, leader, people, photo, quickPhoto, semester } from "./registration";

export const CODE = "ABCDE-FGHJK-MNPQR-STVWX-YZ234";
export const SECRET = google.clientSecret;
export const HARD = `O'Invented "রহিম" \\ back\nnew line; DROP TABLE teams; -- {{word}} $$ NULL`;

/** Something in nearly every table, with everything that is difficult to write into a file. */
export async function fill(admin: Viewer) {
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

export async function readAll(url: string) {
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
