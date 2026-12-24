import { readdirSync, readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FORM_KINDS, FORMS } from "@/lib/forms";
import { wordsInWordFile } from "@/server/docx";
import { PUBLIC_FORMS } from "../../scripts/repo-rules";

/** These files are public. They must stay empty, and the app must accept them. */
describe("the empty forms", () => {
  it("are the only files in their folder", () => {
    expect(readdirSync("forms").map((name) => `forms/${name}`).sort()).toEqual([...PUBLIC_FORMS].sort());
    expect(FORM_KINDS.map((kind) => `forms/${FORMS[kind].file}`)).toEqual(PUBLIC_FORMS);
  });

  it.each(PUBLIC_FORMS.map((file, index) => [file, FORM_KINDS[index]!] as const))("%s uses only words that the app knows", (file, kind) => {
    const used = wordsInWordFile(readFileSync(file));
    const { words, needs } = FORMS[kind];
    expect(used.filter((word) => !(words as readonly string[]).includes(word))).toEqual([]);
    if (needs) expect(used).toContain(needs);
  });

  it.each(PUBLIC_FORMS)("%s holds no ID, phone number, email or author", (file) => {
    const parts = unzipSync(readFileSync(file));
    const xml = Object.entries(parts).filter(([name]) => name.endsWith(".xml"));
    const text = xml.filter(([name]) => name.startsWith("word/")).flatMap(([, data]) => [...strFromU8(data).matchAll(/<w:t(?: [^>]*)?>([^<]*)</g)].map((match) => match[1])).join("");
    expect(text).not.toMatch(/\d{6,}|\S@\S/);
    const core = strFromU8(parts["docProps/core.xml"]!);
    expect(core).not.toMatch(/<(dc:creator|cp:lastModifiedBy)>[^<]+</);
  });
});
