import { describe, expect, it } from "vitest";
import { fillWordFile, wordsInWordFile } from "@/server/docx";
import { makeWord, readWord, readXml } from "../support/docx";

describe("filling a Word file", () => {
  it("fills words that Word has cut into pieces, and keeps the rest", () => {
    const file = makeWord([["Dear {{con", "tact}}, from {", "{ Company }", "} to {{contact}}."], ["No words here."]]);
    expect(wordsInWordFile(file).sort()).toEqual(["company", "contact"]);
    const filled = fillWordFile(file, { values: { contact: "A & <B>", company: "C" } });
    expect(readWord(filled)).toEqual(["Dear A &amp; &lt;B&gt;, from C to A &amp; &lt;B&gt;.", "No words here."]);
    expect(readXml(filled)).toContain('w:top="1440"');
  });

  it("does not read a value as a word, and shows line breaks", () => {
    const filled = fillWordFile(makeWord([["{{a}} {{b}}"]]), { values: { a: "{{b}}", b: "one\ntwo\u0001" } });
    expect(readWord(filled)).toEqual(["{{b}} one\ntwo "]);
  });

  it("makes one page for each copy, with the same margins", () => {
    const filled = fillWordFile(makeWord([["{{student}} at {{company}}"]]), {
      values: { company: "C" },
      copies: [{ student: "One" }, { student: "রহিম O'Two" }, { student: "Three" }],
    });
    expect(readWord(filled).filter(Boolean)).toEqual(["One at C", "রহিম O'Two at C", "Three at C"]);
    expect(readXml(filled).match(/w:top="1440"/g)).toHaveLength(3);
  });

  it("refuses other files, macros and files that unpack to a huge size", () => {
    expect(() => wordsInWordFile(Buffer.from("not a zip"))).toThrow("not a Word file");
    expect(() => wordsInWordFile(makeWord([["x"]], { "word/vbaProject.bin": "x" }))).toThrow("macros");
    expect(() => wordsInWordFile(makeWord([["x"]], { "[Content_Types].xml": "spreadsheet" }))).toThrow("not a Word file");
    expect(() => wordsInWordFile(makeWord([["x"]], { "word/big.xml": "0".repeat(21_000_000) }))).toThrow("not a Word file");
  });
});
