import "server-only";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { files, rateLimits } from "@/server/db/schema";
import { discardLater } from "./files";

/**
 * Deletes ID card photos that belong to no registration a day later, and old counters. Such a photo is
 * left when someone never sends the form, or when Drive did not answer while it was being deleted.
 */
export async function tidyUp() {
  const db = getDb();
  await db.delete(rateLimits).where(lt(rateLimits.startedAt, sql`now() - interval '1 day'`));
  const abandoned = and(eq(files.kind, "id-card"), isNull(files.teamId), lt(files.createdAt, sql`now() - interval '1 day'`));
  const some = db.select({ id: files.id }).from(files).where(abandoned).limit(10);
  // The first condition is checked again, because the form may be sent at this moment.
  const rows = await db.update(files).set({ checkedAt: null }).where(and(abandoned, sql`${files.id} IN ${some}`)).returning();
  await discardLater(rows);
}
