import { describe, expect, it } from "vitest";
import { findForbiddenFiles, insertsData } from "../../scripts/repo-rules.ts";

describe("findForbiddenFiles", () => {
  it("allows code, documents and placeholder images", () => {
    expect(
      findForbiddenFiles([
        "src/app/page.tsx",
        "docs/SPEC.md",
        "drizzle/0000_start.sql",
        "public/placeholder/logo.svg",
      ]),
    ).toEqual([]);
  });

  it.each([
    ".env",
    ".env.local",
    "config/.env.production",
    "students.xlsx",
    "data/Students.CSV",
    "form.pdf",
    "forms/another.docx",
    "2-Mark-Sheet.docx",
    "public/logo.png",
    "src/app/photo.JPG",
    "dump.sql",
    "backup.dump",
    "local.sqlite",
    "client_secret_123.json",
  ])("rejects %s", (file) => {
    expect(findForbiddenFiles([file])).toEqual([file]);
  });
});

describe("insertsData", () => {
  it("spots data in a migration", () => {
    expect(insertsData('INSERT INTO "students" VALUES (1);')).toBe(true);
    expect(insertsData("COPY students FROM stdin;")).toBe(true);
    expect(insertsData('CREATE TABLE "inserts" ("copy" text);')).toBe(false);
  });
});
