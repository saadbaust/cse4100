import { inspect } from "node:util";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createTestDatabase } from "../support/database";

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  database = await createTestDatabase();
  vi.stubEnv("DATABASE_URL", database.url);
});
afterAll(async () => {
  await database.drop();
});

it("never prints the values of a failed query", async () => {
  const { getDb } = await import("@/server/db");
  const db = getDb();
  await db.execute(sql`CREATE TABLE people (phone text UNIQUE)`);
  const insert = () => db.execute(sql`INSERT INTO people (phone) VALUES (${"invented-phone"})`);
  await insert();

  const error = await insert().catch((reason: unknown) => reason);

  const logged = inspect(error, { depth: 10 });
  expect(logged).not.toContain("invented-phone");
  expect(logged).toContain("23505"); // the reason is still visible: a duplicate value
});
