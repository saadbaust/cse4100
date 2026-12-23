import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { databaseState } from "@/lib/environment";
import { getDb } from "@/server/db";
import { appSettings, assets } from "@/server/db/schema";
import journal from "../../../drizzle/meta/_journal.json";
import { logActivity } from "./activity";
import { lockSettings } from "./setup";

type Picture = { url: string; width: number; height: number };
export type AppIdentity = { title: string; department: string | null; logo: Picture; banner: Picture };

/** Neutral values shown until the super admin enters the real details. */
const DEFAULTS: AppIdentity = {
  title: "Industrial Training",
  department: null,
  logo: { url: "/placeholder/logo.svg", width: 48, height: 48 },
  banner: { url: "/placeholder/banner.svg", width: 960, height: 240 },
};

export const getAppIdentity = cache(async (): Promise<AppIdentity> => {
  if (databaseState(process.env) !== "available") return DEFAULTS;
  const db = getDb();
  const [[row], pictures] = await Promise.all([
    db
      .select({
        title: appSettings.appTitle,
        department: appSettings.departmentName,
        logoId: appSettings.logoId,
        bannerId: appSettings.bannerId,
      })
      .from(appSettings),
    db.select({ id: assets.id, width: assets.width, height: assets.height }).from(assets),
  ]);
  const picture = (id: string | null | undefined) => {
    const found = pictures.find((asset) => asset.id === id);
    return found && { url: `/api/assets/${found.id}`, width: found.width, height: found.height };
  };
  return {
    title: row?.title ?? DEFAULTS.title,
    department: row?.department ?? DEFAULTS.department,
    logo: picture(row?.logoId) ?? DEFAULTS.logo,
    banner: picture(row?.bannerId) ?? DEFAULTS.banner,
  };
});

export const appDetailsSchema = z.object({
  title: z.string().trim().min(2, "Enter the app title.").max(80, "The app title is too long."),
  department: z.string().trim().max(120, "The department name is too long."),
});

export async function updateAppDetails(values: z.output<typeof appDetailsSchema>, userId: string) {
  await getDb().transaction(async (tx) => {
    await lockSettings(tx);
    await tx.update(appSettings).set({ appTitle: values.title, departmentName: values.department || null });
    await logActivity(tx, "Changed the app details", userId);
  });
}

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
