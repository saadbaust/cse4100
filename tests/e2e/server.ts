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

if (["ready", "manage", "register", "setup", "recover"].includes(situation!)) {
  const database = await createTestDatabase();
  drop = database.drop;
  await runMigrations(database.url, "drizzle");
  env.DATABASE_URL = database.url;
  if (["ready", "manage", "register"].includes(situation!)) await finishedSetup(database.url);
  if (situation === "ready" || situation === "register") await addSemesters(database.url);
  if (situation === "register") await openRegistration(database.url);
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
