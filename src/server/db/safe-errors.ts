import { inspect } from "node:util";
import { DrizzleQueryError } from "drizzle-orm";

/**
 * A failed query normally prints its values, and PostgreSQL repeats them in its
 * details. Those can be phone numbers or secrets, so logs show only the query
 * text, the error code and the place in the code.
 */
Object.defineProperty(DrizzleQueryError.prototype, inspect.custom, {
  configurable: true,
  value(this: DrizzleQueryError) {
    const cause = this.cause as { code?: string; constraint?: string } | undefined;
    const reason = [cause?.code, cause?.constraint].filter(Boolean).join(" ") || "unknown";
    const place = this.stack?.split("\n").filter((line) => /^\s+at /.test(line)) ?? [];
    return [`Database query failed (${reason}): ${this.query}`, ...place].join("\n");
  },
});
