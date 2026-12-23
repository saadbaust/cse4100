import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { findForbiddenFiles, insertsData } from "./repo-rules.ts";

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean);

// The history is checked too, because deleting a file does not remove it from Git.
const everCommitted = git("log", "--all", "--diff-filter=A", "--name-only", "--format=", "-z");
const files = [...new Set([...git("ls-files", "-z"), ...everCommitted.map((file) => file.trim())])];

const problems = [
  ...findForbiddenFiles(files).map((file) => `${file}: this file type must not be committed`),
  ...git("ls-files", "-z", "drizzle/*.sql")
    .filter((file) => insertsData(readFileSync(file, "utf8")))
    .map((file) => `${file}: migrations must not insert data`),
];

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Checked ${files.length} files. No forbidden files found.`);
