import "server-only";

/** A problem the person can understand and fix. Its message is shown on the page. */
export class UserError extends Error {}

/** PostgreSQL reports a broken "unique" rule with this code. */
export function isDuplicate(error: unknown) {
  return ((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code) === "23505";
}
