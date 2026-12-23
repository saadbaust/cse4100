// Runs after `next build`, so a failed build or migration stops the deployment.
import { databaseState } from "../src/lib/environment.ts";
import { runMigrations } from "../src/server/db/migrations.ts";

const state = databaseState(process.env);

if (state === "preview") {
  console.log("Preview deployment: the database is left alone.");
} else if (state === "missing") {
  console.log("No database is connected yet: skipping migrations.");
} else {
  try {
    const applied = await runMigrations(process.env.DATABASE_URL!, "drizzle");
    console.log(applied.length ? `Applied migrations: ${applied.join(", ")}` : "The database is up to date.");
  } catch (error) {
    // Only the message is printed. The full error can contain connection details.
    console.error(error instanceof Error ? error.message : "The migration failed.");
    process.exit(1);
  }
}
