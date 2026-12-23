import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { rateLimits } from "@/server/db/schema";

/**
 * Counts one attempt and returns false when there were too many. The time runs from
 * the first attempt, or with "fromLast" from the last one that was still allowed.
 */
export async function takeAttempt(key: string, rule: { limit: number; minutes: number; fromLast?: boolean }): Promise<boolean> {
  const expired = sql`${rateLimits.startedAt} < now() - make_interval(mins => ${rule.minutes})`;
  const restart = rule.fromLast ? sql`${rateLimits.attempts} < ${rule.limit}` : sql`false`;
  // One statement, so attempts that arrive together are all counted.
  const [row] = await getDb()
    .insert(rateLimits)
    .values({ key, attempts: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        attempts: sql`CASE WHEN ${expired} THEN 1 ELSE ${rateLimits.attempts} + 1 END`,
        startedAt: sql`CASE WHEN ${expired} OR ${restart} THEN now() ELSE ${rateLimits.startedAt} END`,
      },
    })
    .returning({ attempts: rateLimits.attempts });
  return row!.attempts <= rule.limit;
}

export async function clearAttempts(key: string) {
  await getDb().delete(rateLimits).where(eq(rateLimits.key, key));
}
