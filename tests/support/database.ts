import { randomBytes } from "node:crypto";
import pg from "pg";
import { runMigrations } from "../../src/server/db/migrations.ts";

const server = process.env.TEST_DATABASE_SERVER ?? "postgres://postgres:postgres@127.0.0.1:5432";

async function onServer(sql: string) {
  const client = new pg.Client({ connectionString: `${server}/postgres` });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Creates an empty database for one test file. */
export async function createTestDatabase() {
  const name = `test_${randomBytes(6).toString("hex")}`;
  await onServer(`CREATE DATABASE ${name}`);
  return {
    url: `${server}/${name}`,
    drop: () => onServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  };
}

/** Creates a migrated database and makes the app code use it. Call from beforeAll. */
export async function useTestDatabase() {
  const database = await createTestDatabase();
  await runMigrations(database.url, "drizzle");
  process.env.DATABASE_URL = database.url;
  return database;
}
