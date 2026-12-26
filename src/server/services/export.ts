import "server-only";
import path from "node:path";
import { and, asc, desc, eq, getTableColumns, inArray, is, isNotNull, ne, sql, type SQL } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { strToU8, zipSync } from "fflate";
import { toDhakaInput } from "@/lib/dates";
import { cleanName } from "@/lib/files";
import { groupName } from "@/lib/groups";
import { getDb } from "@/server/db";
import { MIGRATIONS_TABLE, readMigrations } from "@/server/db/migrations";
import * as schema from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { getAppIdentity } from "./settings";

const { activityLog, appSettings, files, googleConnections, googleCredentials, rateLimits, semesters, students, teams } = schema;

/** Such as "2027-01-05 18.30". */
const stamp = () => toDhakaInput(new Date()).replace("T", " ").replace(":", ".");

// ---------- The database ----------

const allTables = Object.values(schema).filter((value) => is(value, PgTable));

/** A table comes after the tables that its rows point to. */
export function sortedTables(): PgTable[] {
  const sorted: PgTable[] = [];
  const open = new Set<PgTable>();
  const visit = (table: PgTable) => {
    if (sorted.includes(table)) return;
    if (open.has(table)) throw new Error(`The table ${getTableConfig(table).name} points to itself.`);
    open.add(table);
    for (const key of getTableConfig(table).foreignKeys) visit(key.reference().foreignTable);
    sorted.push(table);
  };
  allTables.forEach(visit);
  return sorted;
}

/**
 * These values are not in the file. The secrets are locked with the password of this database, so they are useless
 * elsewhere. An empty secret makes the new app ask for the Google values and the recovery code.
 */
const LEFT_OUT = new Map<unknown, SQL>([
  [appSettings.sessionSecret, sql`NULL`],
  [appSettings.setupTokenHash, sql`NULL`],
  [googleCredentials.encryptedSecret, sql`''`],
  [googleConnections.encryptedToken, sql`''`],
]);
const WITHOUT_ROWS: PgTable[] = [rateLimits];
const ROWS_AT_ONCE = 200;

type Reader = Pick<ReturnType<typeof getDb>, "execute">;

/** What the restore page reads. The values are written as PostgreSQL shows them. */
export type DatabaseCopy = { format: 1; madeAt: string; migrations: { tag: string; hash: string }[]; tables: Record<string, { columns: string[]; rows: (string | null)[][] }> };

/** PostgreSQL itself writes the values, so every type comes back exactly. */
async function writeRows(db: Reader, table: PgTable) {
  const { name } = getTableConfig(table);
  const columns = Object.values(getTableColumns(table));
  const values = columns.map((column) => sql`quote_nullable((${LEFT_OUT.get(column) ?? sql`${column}`})::text)`);
  const texts = columns.map((column) => sql`(${LEFT_OUT.get(column) ?? sql`${column}`})::text`);
  const { rows } = await db.execute<{ line: string; row: (string | null)[] }>(
    sql`SELECT concat_ws(', ', ${sql.join(values, sql`, `)}) AS line, json_build_array(${sql.join(texts, sql`, `)}) AS row FROM ${table}`,
  );
  const into = `INSERT INTO "${name}" (${columns.map((column) => `"${column.name}"`).join(", ")}) VALUES`;
  const parts: string[] = [];
  for (let start = 0; start < rows.length; start += ROWS_AT_ONCE) {
    parts.push(`${into}\n${rows.slice(start, start + ROWS_AT_ONCE).map(({ line }) => `(${line})`).join(",\n")};`);
  }
  return { name, script: parts.join("\n"), copy: { columns: columns.map((column) => column.name), rows: rows.map(({ row }) => row) } };
}

/** One file that builds the tables in an empty PostgreSQL database and fills them. */
export async function writeDatabase(): Promise<{ script: string; copy: DatabaseCopy }> {
  const migrations = await readMigrations(path.join(process.cwd(), "drizzle"));
  return getDb().transaction(
    async (tx) => {
      // The text of dates and pictures must not depend on the settings of a server.
      await tx.execute(sql`SELECT set_config('TimeZone', 'UTC', true), set_config('DateStyle', 'ISO', true), set_config('bytea_output', 'hex', true), set_config('IntervalStyle', 'postgres', true)`);
      const { rows: applied } = await tx.execute<{ tag: string; hash: string; line: string }>(
        sql`SELECT tag, hash, concat_ws(', ', quote_literal(tag), quote_literal(hash), quote_literal(applied_at::text)) AS line FROM schema_migrations ORDER BY tag`,
      );
      const steps = applied.map(({ tag, hash }) => {
        const migration = migrations.find((item) => item.tag === tag && item.hash === hash);
        if (!migration) throw new UserError("The database and the app don't belong to the same version. Reload the page in a minute.");
        return migration.statements.map((statement) => `${statement.trim().replace(/;$/, "")};`).join("\n");
      });
      const data: Awaited<ReturnType<typeof writeRows>>[] = [];
      for (const table of sortedTables()) if (!WITHOUT_ROWS.includes(table)) data.push(await writeRows(tx, table));
      const script = [
        "-- A copy of the whole database. Load it into an empty PostgreSQL database. It has personal data, so keep it private.",
        "BEGIN;",
        "SET LOCAL client_encoding = 'UTF8';",
        "SET LOCAL standard_conforming_strings = on;",
        "DO $$ BEGIN IF to_regclass('public.schema_migrations') IS NOT NULL THEN RAISE EXCEPTION 'This database is not empty. Load the file into an empty one.'; END IF; END $$;",
        ...steps,
        `${MIGRATIONS_TABLE};`,
        `INSERT INTO schema_migrations (tag, hash, applied_at) VALUES\n${applied.map(({ line }) => `(${line})`).join(",\n")};`,
        ...data.map((table) => table.script).filter(Boolean),
        "COMMIT;",
        "",
      ].join("\n");
      const tables = Object.fromEntries(data.map(({ name, copy }) => [name, copy]));
      return { script, copy: { format: 1, madeAt: new Date().toISOString(), migrations: applied.map(({ tag, hash }) => ({ tag, hash })), tables } };
    },
    // Everything is read as it was at one moment, also while somebody registers.
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

const HOW_TO_MOVE = `MOVE THE APP TO ANOTHER HOSTING

You need: a hosting with Node.js 24 and PostgreSQL, the code from GitHub, and the zip files that you downloaded.

1. Put the code on the new hosting. Give it an empty PostgreSQL database as DATABASE_URL. Build it with "npm run build" and
   start it with "npm start".
2. Open the new website and follow the setup. Sign in with the same Google account that is super admin in the old app. Write
   down the new recovery code.
3. Connect Google Drive.
4. Open Admin settings, Backup, "Restore the database", and choose this zip file. Everything in the app is replaced by it.
5. Sign in again. Everything is back, as it was when you downloaded it.
6. On the same page, press "Restore the files" and choose the zip files with the photos and documents. The app puts back what
   is not in the Drive.
7. Close the old website. Two apps must not use the same Google Drive at the same time.

ANOTHER WAY, WITHOUT THE PAGE
The file database.sql builds and fills an empty PostgreSQL database with common tools:
   psql "ADDRESS-OF-THE-NEW-DATABASE" -f database.sql
Do it before you start the app. Then open /recover on the new website and enter the old recovery code and the Google values.
If the old recovery code is lost, choose a new one with 25 letters and numbers, but without I, L, O and U, and run this in the
new database, with your code in capital letters:
   UPDATE app_settings SET recovery_code_hash = encode(sha256('YOURCODE'), 'hex');

NOT IN THIS FILE
- Photos and documents. Download them with "All files".
- The Google Client Secret and the permission for Google Drive. You enter them in the setup.

This file has names, phone numbers and emails of real people. Keep it private, and never put it on GitHub.
`.replaceAll("\n", "\r\n");

export async function exportDatabase(userId: string) {
  const { script, copy } = await writeDatabase();
  const data = zipSync({ "database.json": strToU8(JSON.stringify(copy)), "database.sql": strToU8(script), "READ ME.txt": strToU8(HOW_TO_MOVE) });
  const name = `${cleanName(`${(await getAppIdentity()).title} - Database ${stamp()}`, 120)}.zip`;
  await logActivity(getDb(), "Downloaded the database", userId, { detail: name });
  return { name, data };
}

// ---------- The files in Google Drive ----------

export type ExportFile = { id: string; path: string; size: number; kind: string; mimeType: string };

/** Every file that belongs to a team, with its place in the zip. The browser fetches them one by one. */
export async function listExportFiles(userId: string): Promise<{ name: string; files: ExportFile[] }> {
  const rows = await getDb()
    .select({
      id: files.id, kind: files.kind, name: files.name, size: files.size, mimeType: files.mimeType,
      semester: semesters.name, groupNumber: teams.groupNumber, leader: students.studentId,
    })
    .from(files)
    .innerJoin(semesters, eq(semesters.id, files.semesterId))
    .innerJoin(teams, eq(teams.id, files.teamId))
    .innerJoin(students, eq(students.id, teams.leaderStudentId))
    .where(and(isNotNull(files.checkedAt), ne(files.kind, "test")))
    .orderBy(asc(semesters.createdAt), asc(teams.groupNumber), asc(students.studentId), asc(files.name), asc(files.id));
  const used = new Set<string>();
  const list = rows.map(({ id, kind, name, size, mimeType, semester, groupNumber, leader }) => {
    const folder = `${cleanName(semester)}/${groupNumber === null ? cleanName(`Waiting - ${leader}`) : groupName(groupNumber)}`;
    const clean = cleanName(name, 120);
    // Windows does not tell "A.jpg" from "a.jpg".
    let place = `${folder}/${clean}`;
    for (let n = 2; used.has(place.toLowerCase()); n++) place = `${folder}/${n} - ${clean}`;
    used.add(place.toLowerCase());
    return { id, path: place, size, kind, mimeType };
  });
  await logActivity(getDb(), "Downloaded all files", userId, { detail: `${list.length} files` });
  return { name: cleanName(`${(await getAppIdentity()).title} - Files ${stamp()}`, 120), files: list };
}

/** What the page shows before anything is downloaded. */
export async function getExportState() {
  const count = async (table: PgTable) => (await getDb().select({ n: sql<number>`count(*)::int` }).from(table))[0]!.n;
  const [[total], last, ...current] = await Promise.all([
    getDb()
      .select({ files: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${files.size}), 0)::float8` })
      .from(files)
      .where(and(isNotNull(files.checkedAt), isNotNull(files.teamId), ne(files.kind, "test"))),
    getDb()
      .selectDistinctOn([activityLog.action], { action: activityLog.action, at: activityLog.at })
      .from(activityLog)
      .where(inArray(activityLog.action, ["Downloaded the database", "Downloaded all files"]))
      .orderBy(activityLog.action, desc(activityLog.at)),
    count(semesters), count(students), count(teams),
  ]);
  const when = (action: string) => last.find((row) => row.action === action)?.at ?? null;
  return { ...total!, databaseAt: when("Downloaded the database"), filesAt: when("Downloaded all files"), current: { semesters: current[0], students: current[1], teams: current[2] } };
}
