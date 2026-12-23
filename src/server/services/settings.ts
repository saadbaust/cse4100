import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { databaseState } from "@/lib/environment";
import { getDb } from "@/server/db";
import { appSettings } from "@/server/db/schema";
import journal from "../../../drizzle/meta/_journal.json";

export type AppIdentity = { title: string; department: string | null };

/** Neutral text shown until the super admin enters the real details. */
const DEFAULTS: AppIdentity = { title: "Industrial Training", department: null };

export const getAppIdentity = cache(async (): Promise<AppIdentity> => {
  if (databaseState(process.env) !== "available") return DEFAULTS;
  const [row] = await getDb().select().from(appSettings).limit(1);
  return {
    title: row?.appTitle ?? DEFAULTS.title,
    department: row?.departmentName ?? DEFAULTS.department,
  };
});

/** For the header and page title, which must still appear when the database is down. */
export async function getAppIdentityOrDefault(): Promise<AppIdentity> {
  try {
    return await getAppIdentity();
  } catch {
    return DEFAULTS;
  }
}

export type DatabaseCheck = { ok: true } | { ok: false; reason: "unreachable" | "not-prepared" };

export async function checkDatabase(): Promise<DatabaseCheck> {
  try {
    await getDb().execute(sql`SELECT 1`);
  } catch (error) {
    console.error("Database check failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, reason: "unreachable" };
  }
  try {
    const { rows } = await getDb().execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM schema_migrations`,
    );
    const ready = (rows[0]?.count ?? 0) >= journal.entries.length;
    return ready ? { ok: true } : { ok: false, reason: "not-prepared" };
  } catch {
    return { ok: false, reason: "not-prepared" };
  }
}
