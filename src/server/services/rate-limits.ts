import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { rateLimits } from "@/server/db/schema";

/** Counts one attempt and returns false when there were too many. */
export async function takeAttempt(key: string, rule: { limit: number; minutes: number }): Promise<boolean> {
  const expired = sql`${rateLimits.startedAt} < now() - make_interval(mins => ${rule.minutes})`;
  // One statement, so attempts that arrive together are all counted.
  const [row] = await getDb()
    .insert(rateLimits)
    .values({ key, attempts: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        attempts: sql`CASE WHEN ${expired} THEN 1 ELSE ${rateLimits.attempts} + 1 END`,
        startedAt: sql`CASE WHEN ${expired} THEN now() ELSE ${rateLimits.startedAt} END`,
      },
    })
    .returning({ attempts: rateLimits.attempts });
  return row!.attempts <= rule.limit;
}
