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

it("gives the whole database and the list of all files only to super admins", () => {
  const routes = sources.filter(({ file }) => file.startsWith("app/api/export/"));
  expect(routes).toHaveLength(2);
  for (const { file, text } of routes) expect(text, file).toMatch(/if \(!viewer\?\.isSuperAdmin\) return [^\n]*404/);
});

/** These work before anyone can sign in. They check a setup cookie, the Client Secret or the recovery code, and count tries. */
const PUBLIC_ACTIONS = ["(site)/recover/actions.ts recover", "(site)/setup/actions.ts resumeOnThisDevice", "(site)/setup/actions.ts saveGoogleValues"];

it("starts every action with a permission check", () => {
  const actions = sources
    .filter(({ text }) => text.startsWith('"use server";'))
    .flatMap(({ file, text }) => text.split("export async function ").slice(1).map((body) => ({ file: file.replace("app/", ""), body })))
    .map(({ file, body }) => ({ file, name: `${file} ${body.split("(")[0]}`, firstLine: body.slice(body.indexOf("{\n") + 2).split("\n")[0]! }));
  expect(actions.length).toBeGreaterThan(40);
  const open = actions.filter(({ firstLine }) => !/await require(User|Staff|Admin|SuperAdmin|Semester)\(/.test(firstLine));
  expect(open.map(({ name }) => name).sort()).toEqual(PUBLIC_ACTIONS);
  for (const { file, name, firstLine } of actions) {
    if (file.startsWith("admin/(manage)/")) expect(firstLine, name).toMatch(/await require(Admin|SuperAdmin)\(/);
    else if (file.startsWith("admin/")) expect(firstLine, name).toMatch(/await require(Staff|Semester)\(/);
  }
});

it("never makes a Drive file public and asks Google for the smallest permission", () => {
  for (const { file, text } of sources) {
    expect(text, file).not.toMatch(/\/permissions|anyoneWithLink|"anyone"/);
    const scopes = text.match(/googleapis\.com\/auth\/[a-z.]+/g) ?? [];
    expect(scopes.filter((scope) => !scope.endsWith("/drive.file")), file).toEqual([]);
  }
});
