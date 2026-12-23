// Starts the built app for one test situation: node tests/e2e/server.ts <situation> <port>
import { spawn } from "node:child_process";
import { runMigrations } from "../../src/server/db/migrations.ts";
import { createTestDatabase } from "../support/database.ts";

const [situation, port = "3100"] = process.argv.slice(2);
const env = { ...process.env };
delete env.DATABASE_URL;
delete env.VERCEL_ENV;
let drop = async () => {};

if (situation === "ready") {
  const database = await createTestDatabase();
  drop = database.drop;
  await runMigrations(database.url, "drizzle");
  env.DATABASE_URL = database.url;
} else if (situation === "broken") {
  env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/none";
} else if (situation === "preview") {
  env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/none";
  env.VERCEL_ENV = "preview";
}

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], {
  env,
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.kill(signal));
app.on("exit", async () => {
  await drop();
  process.exit();
});
