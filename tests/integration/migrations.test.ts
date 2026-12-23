import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "@/server/db/migrations";
import { createTestDatabase } from "../support/database";

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeEach(async () => {
  database = await createTestDatabase();
});
afterEach(async () => {
  await database.drop();
});

async function migrationFolder(files: Record<string, string>) {
  const folder = await mkdtemp(path.join(tmpdir(), "migrations-"));
  await mkdir(path.join(folder, "meta"));
  await writeFile(
    path.join(folder, "meta/_journal.json"),
    JSON.stringify({ entries: Object.keys(files).map((tag) => ({ tag })) }),
  );
  for (const [tag, sql] of Object.entries(files)) {
    await writeFile(path.join(folder, `${tag}.sql`), sql);
  }
  return folder;
}

async function query(sql: string) {
  const client = new pg.Client({ connectionString: database.url });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

describe("runMigrations", () => {
  it("applies the real migrations to an empty database, then has nothing left to do", async () => {
    expect((await runMigrations(database.url, "drizzle")).length).toBeGreaterThan(0);
    expect(await runMigrations(database.url, "drizzle")).toEqual([]);
    expect(await query("SELECT * FROM app_settings")).toEqual([]);
  });

  it("applies each migration once when several runs start together", async () => {
    const folder = await migrationFolder({
      "0000_a": "CREATE TABLE a (id int); SELECT pg_sleep(0.3);",
      "0001_b": "CREATE TABLE b (id int);--> statement-breakpoint\nALTER TABLE b ADD note text;",
    });
    const runs = await Promise.all([1, 2, 3, 4].map(() => runMigrations(database.url, folder)));
    expect(runs.flat().sort()).toEqual(["0000_a", "0001_b"]);
  });

  it("saves nothing when one migration fails", async () => {
    const folder = await migrationFolder({
      "0000_good": "CREATE TABLE good (id int);",
      "0001_bad": "CREATE TABLE oops (;",
    });
    await expect(runMigrations(database.url, folder)).rejects.toThrow(/0001_bad/);
    expect(await query("SELECT to_regclass('good') AS found")).toEqual([{ found: null }]);
  });

  it("refuses to continue when an applied migration was edited", async () => {
    const folder = await migrationFolder({ "0000_a": "CREATE TABLE a (id int);" });
    await runMigrations(database.url, folder);
    await writeFile(path.join(folder, "0000_a.sql"), "CREATE TABLE a (id bigint);");
    await expect(runMigrations(database.url, folder)).rejects.toThrow(/changed/);
  });
});
