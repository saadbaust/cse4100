import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => ({ file: file.split(path.sep).join("/"), text: readFileSync(path.join("src", file), "utf8") }));

it("reads only known variables, so none can switch on a login shortcut", () => {
  const names = new Set(sources.flatMap(({ text }) => [...text.matchAll(/\benv\.([A-Z_]+)/g)].map((m) => m[1])));
  expect([...names].sort()).toEqual([
    "AUTH_TRUST_HOST",
    "DATABASE_URL",
    "NODE_ENV",
    "VERCEL_ENV",
    "VERCEL_PROJECT_PRODUCTION_URL",
  ]);
});

it("checks permission in every private page", () => {
  const privatePages = sources.filter(({ file }) => /^app\/(admin|\(site\)\/(team|register))\/.*page\.tsx$/.test(file));
  expect(privatePages.length).toBeGreaterThan(10);
  for (const { file, text } of privatePages) {
    expect(text, file).toMatch(/await require(User|Staff|Admin|SuperAdmin)\(\)|await requireSemester\(/);
  }
});

it("checks that the person may see the semester on every page inside a semester", () => {
  const pages = sources.filter(({ file }) => /^app\/admin\/(s|\(manage\)\/semesters)\/\[semester\]\/.*(page|layout)\.tsx$/.test(file));
  expect(pages.length).toBeGreaterThan(8);
  for (const { file, text } of pages) expect(text, file).toContain("await requireSemester(");
});

it("starts every admin and leader action with a permission check", () => {
  const actions = sources
    .filter(({ file }) => /^app\/(admin|\(site\)\/register)\/.*actions\.ts$/.test(file))
    .flatMap(({ file, text }) => text.split("export async function ").slice(1).map((body) => ({ file, body })));
  expect(actions.length).toBeGreaterThan(12);
  for (const { file, body } of actions) {
    const [name, firstLine] = [body.split("(")[0], body.slice(body.indexOf("{\n") + 2).split("\n")[0]];
    expect(firstLine, `${file} ${name}`).toMatch(file.startsWith("app/admin/") ? /await require(Staff|Admin|SuperAdmin|Semester)\(/ : /await requireUser\(/);
  }
});

it("never makes a Drive file public and asks Google for the smallest permission", () => {
  for (const { file, text } of sources) {
    expect(text, file).not.toMatch(/\/permissions|anyoneWithLink|"anyone"/);
    const scopes = text.match(/googleapis\.com\/auth\/[a-z.]+/g) ?? [];
    expect(scopes.filter((scope) => !scope.endsWith("/drive.file")), file).toEqual([]);
  }
});
