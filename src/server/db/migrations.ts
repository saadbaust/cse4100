import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

// Any fixed number works. It must stay the same so that all runs share one lock.
const LOCK_ID = 410_020_261;

export const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS schema_migrations (
  tag text PRIMARY KEY,
  hash text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;

type Migration = { tag: string; hash: string; statements: string[] };

export async function readMigrations(folder: string): Promise<Migration[]> {
  const journal = JSON.parse(await readFile(path.join(folder, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  return Promise.all(
    journal.entries.map(async ({ tag }) => {
      const sql = await readFile(path.join(folder, `${tag}.sql`), "utf8");
      return {
        tag,
        hash: createHash("sha256").update(sql).digest("hex"),
        statements: sql.split("--> statement-breakpoint").filter((part) => part.trim()),
      };
    }),
  );
}

/**
 * Applies every new migration in one transaction and returns their names.
 * The lock belongs to the transaction, so it also works through Neon's
 * connection pooler and is released if the run crashes.
 */
export async function runMigrations(databaseUrl: string, folder: string): Promise<string[]> {
  const migrations = await readMigrations(folder);
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 30_000 });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
    await client.query(MIGRATIONS_TABLE);
    const { rows } = await client.query<{ tag: string; hash: string }>(
      "SELECT tag, hash FROM schema_migrations",
    );
    const appliedHashes = new Map(rows.map((row) => [row.tag, row.hash]));

    const applied: string[] = [];
    for (const { tag, hash, statements } of migrations) {
      const appliedHash = appliedHashes.get(tag);
      if (appliedHash === hash) continue;
      if (appliedHash) throw new Error(`Migration ${tag} was changed after it was applied.`);
      try {
        for (const statement of statements) await client.query(statement);
      } catch (cause) {
        throw new Error(`Migration ${tag} failed: ${(cause as Error).message}`, { cause });
      }
      await client.query("INSERT INTO schema_migrations (tag, hash) VALUES ($1, $2)", [tag, hash]);
      applied.push(tag);
    }
    await client.query("COMMIT");
    return applied;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
