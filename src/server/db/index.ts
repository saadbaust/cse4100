import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { databaseState } from "@/lib/environment";
import "./safe-errors";
import * as schema from "./schema";

function connect() {
  if (databaseState(process.env) !== "available") {
    throw new Error("The database is not available in this deployment.");
  }
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
  });
  // Without a listener, a dropped idle connection would stop the server.
  pool.on("error", (error) => console.error("Database connection lost:", error.message));
  attachDatabasePool(pool);
  return drizzle(pool, { schema });
}

const store = globalThis as typeof globalThis & { database?: ReturnType<typeof connect> };

export function getDb() {
  return (store.database ??= connect());
}

export type Database = ReturnType<typeof connect>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
