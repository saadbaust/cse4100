// Starts the built app for one test situation: node tests/e2e/server.ts <situation> <port>
import { spawn } from "node:child_process";
import pg from "pg";
import { encryptSecret } from "../../src/server/crypto/vault.ts";
import { hashRecoveryCode } from "../../src/server/crypto/recovery-code.ts";
import { runMigrations } from "../../src/server/db/migrations.ts";
import { createTestDatabase } from "../support/database.ts";
import { client, people, RECOVERY_CODE, semesters } from "../support/invented.ts";

const [situation, port = "3100"] = process.argv.slice(2);
const env = { ...process.env };
delete env.DATABASE_URL;
delete env.VERCEL_ENV;
// The tests send browser uploads to this port, because the browser can't reach the fake Google by itself.
env.FAKE_GOOGLE_PORT = String(Number(port) + 1000);
let drop = async () => {};

/** A finished setup with one super admin and one course teacher. */
async function finishedSetup(databaseUrl: string, keyUrl = databaseUrl) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  await db.query("INSERT INTO app_settings (setup_completed_at, recovery_code_hash) VALUES (now(), $1)", [
    hashRecoveryCode(RECOVERY_CODE),
  ]);
  await db.query("INSERT INTO google_credentials (client_id, encrypted_secret) VALUES ($1, $2)", [
    client.clientId,
    encryptSecret(client.clientSecret, "google-client-secret", keyUrl),
  ]);
  for (const [person, isSuperAdmin] of [[people.owner, true], [people.teacher, false]] as const) {
    const { rows } = await db.query("INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id", [
      person.email,
      person.name,
    ]);
    await db.query("INSERT INTO staff (user_id, is_super_admin) VALUES ($1, $2)", [rows[0].id, isSuperAdmin]);
  }
  await db.end();
}

/** Two semesters. The teacher is assigned to one of them. */
async function addSemesters(databaseUrl: string) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  for (const { id, name, code } of [semesters.other, semesters.assigned]) {
    await db.query("INSERT INTO semesters (id, name, course_code) VALUES ($1, $2, $3)", [id, name, code]);
    await db.query("INSERT INTO students (semester_id, student_id, name) VALUES ($1, $2, $3)", [id, "990001", "Invented Student"]);
  }
  await db.query("INSERT INTO semester_teachers SELECT $1, id FROM users WHERE email = $2", [
    semesters.assigned.id,
    people.teacher.email,
  ]);
  await db.end();
}

/** Google Drive is connected and registration is open in the teacher's semester. */
async function openRegistration(databaseUrl: string) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  await db.query("INSERT INTO google_connections (purpose, account_id, email, encrypted_token) VALUES ('drive', $1, $2, $3)", [
    "id-of-drive@example.test",
    "drive@example.test",
    encryptSecret("drive-refresh", "google-drive-token", databaseUrl),
  ]);
  await db.query("UPDATE semesters SET registration_switch = 'open', registrations_per_hour = 2 WHERE id = $1", [semesters.assigned.id]);
  await db.query(
    "INSERT INTO students (semester_id, student_id, name) SELECT $1, (990100 + n)::text, 'Invented Member ' || n FROM generate_series(1, 15) n",
    [semesters.assigned.id],
  );
  await db.query("INSERT INTO companies (name, address, website) VALUES ('Saved Invented Company', 'Saved Road 5', 'https://saved.example/')");
  await db.end();
}

/** Four of five groups go to one company. One of them was emailed before, and one has another contact and other dates. */
async function spreadCompanies(databaseUrl: string) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const change = (set: string, group: number) => db.query(`UPDATE team_placements p SET ${set} FROM teams t WHERE t.id = p.team_id AND t.group_number = $1`, [group]);
  await change("emailed_at = now() - interval '1 day'", 1);
  await change("company_name = 'saved invented company ltd.', contact_name = 'Second Contact', contact_email = 'second@example.test', starts_on = '2031-01-15'", 4);
  await change("company_name = 'Other Invented Company'", 5);
  await db.end();
}

/** Names as difficult as they can be: 120 letters without a space, Bangla with an apostrophe, and signs of web pages. */
async function addLongNames(databaseUrl: string) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const names = { "990102": "X".repeat(120), "990103": "রহিম O'Invented উদ্দিন", "990104": "<b>Bold</b> & \"Quoted\" {{group}}" };
  for (const [id, name] of Object.entries(names)) await db.query("UPDATE students SET name = $1 WHERE student_id = $2", [name, id]);
  await db.query("UPDATE semesters SET registrations_per_hour = 100");
  await db.end();
}

/** Approved teams that go to the same verified company. */
async function approveTeams(databaseUrl: string, numbers = [1, 2]) {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  for (const n of numbers) {
    await db.query(
      `WITH leader AS (INSERT INTO users (email, name) VALUES ($2, 'Invented Leader') RETURNING id),
        me AS (SELECT id FROM students WHERE semester_id = $1 AND student_id = $3),
        team AS (INSERT INTO teams (semester_id, leader_user_id, leader_student_id, phone, can_take_more, status, group_number, decided_at, filed_at, submitted_email)
          SELECT $1, leader.id, me.id, '01000000000', false, 'approved', $4, now(), now(), $2 FROM leader, me RETURNING id),
        members AS (INSERT INTO team_members (team_id, student_id) SELECT team.id, s.id FROM team, students s WHERE s.semester_id = $1 AND s.student_id IN ($3, $5) RETURNING student_id, team_id),
        locks AS (INSERT INTO student_locks (semester_id, student_id, team_id) SELECT $1, student_id, team_id FROM members)
       INSERT INTO team_placements (team_id, company_id, company_name, address, contact_name, contact_designation, contact_email, contact_phone, type_of_work, starts_on, ends_on, verified_at)
       SELECT team.id, c.id, c.name, c.address, 'Invented Contact', 'HR', 'hr@example.test', '01000000000', 'Web', '2031-01-10', '2031-01-30', now() FROM team, companies c`,
      [semesters.assigned.id, `leader${n}@example.test`, `99010${n}`, n, `99011${n}`],
    );
  }
  await db.end();
}

if (["ready", "manage", "register", "forms", "journey", "moved", "emails", "setup", "recover"].includes(situation!)) {
  const database = await createTestDatabase();
  drop = database.drop;
  await runMigrations(database.url, "drizzle");
  env.DATABASE_URL = database.url;
  // "moved" is a new app on another hosting. The test at the end of journey.spec.ts restores into it.
  if (["ready", "manage", "register", "forms", "journey", "moved", "emails"].includes(situation!)) await finishedSetup(database.url);
  if (["ready", "register", "forms", "journey", "emails"].includes(situation!)) await addSemesters(database.url);
  if (["register", "forms", "journey", "emails"].includes(situation!)) await openRegistration(database.url);
  if (situation === "forms") await approveTeams(database.url);
  if (situation === "emails") {
    await approveTeams(database.url, [1, 2, 3, 4, 5]);
    await spreadCompanies(database.url);
  }
  if (situation === "journey") await addLongNames(database.url);
  // The values were saved while the database had another password.
  if (situation === "recover") await finishedSetup(database.url, database.url.replace(/:[^:@]+@/, ":old-password@"));
} else if (situation === "broken" || situation === "preview") {
  env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/none";
  if (situation === "preview") env.VERCEL_ENV = "preview";
}

const app = spawn(
  process.execPath,
  ["--import", "./tests/support/fake-google.ts", "node_modules/next/dist/bin/next", "start", "-p", port],
  { env, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.kill(signal));
app.on("exit", async () => {
  await drop();
  process.exit();
});
