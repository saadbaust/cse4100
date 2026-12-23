export type DatabaseState = "available" | "missing" | "preview";

/**
 * Preview deployments can receive the production database address, so they are
 * never allowed to use it (docs/DECISIONS.md, 15).
 */
export function databaseState(env: Record<string, string | undefined>): DatabaseState {
  if (env.VERCEL_ENV === "preview") return "preview";
  return env.DATABASE_URL?.trim() ? "available" : "missing";
}
