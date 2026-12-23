import "server-only";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { UserError } from "@/server/services/errors";

const MAIN = "word/document.xml";
const MAX_UNPACKED = 20_000_000;
const NOT_WORD = "This is not a Word file that can be used. Save it in Word as “Word Document (.docx)”.";

const WORD = /\{\{\s*([^{}]*?)\s*\}\}/g;
const findWords = (text: string) => [...new Set([...text.matchAll(WORD)].map(([, word]) => word!.toLowerCase()))];

type Parts = Record<string, Uint8Array>;

function unpack(file: Uint8Array): Parts {
  let size = 0;
  let parts: Parts;
  try {
    parts = unzipSync(file, {
      filter: ({ originalSize }) => {
        size += originalSize;
        if (size > MAX_UNPACKED) throw new Error("Too large");
        return true;
      },
    });
  } catch {
    throw new UserError(NOT_WORD);
  }
  const types = parts["[Content_Types].xml"];
  if (!parts[MAIN] || !types || !strFromU8(types).includes("wordprocessingml.document.main+xml")) throw new UserError(NOT_WORD);
  if (Object.keys(parts).some((name) => /vbaProject|activeX|embeddings\//i.test(name))) {
    throw new UserError("This Word file contains macros or embedded files. Please save it without them.");
  }
  return parts;
}

/** The page itself, and the headers and footers. */
const textParts = (parts: Parts) => Object.keys(parts).filter((name) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(name));

type Piece = { from: number; to: number; text: string };

/** The pieces of visible text, one list for each paragraph. Word often cuts one word into several pieces. */
function paragraphs(xml: string): Piece[][] {
  const groups: Piece[][] = [[]];
  for (const match of xml.matchAll(/<w:p[ >]|<\/w:p>|<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)) {
    if (match[1] === undefined) groups.push([]);
    else groups.at(-1)!.push({ from: match.index, to: match.index + match[0].length, text: match[1] });
  }
  return groups.filter((group) => group.length > 0);
}

export function wordsInWordFile(file: Uint8Array) {
  const parts = unpack(file);
  const text = textParts(parts).flatMap((name) => paragraphs(strFromU8(parts[name]!)).map((group) => group.map((piece) => piece.text).join("")));
  return findWords(text.join("\n"));
}

const escape = (text: string) =>
  text
    .replace(/[^\P{Cc}\n]/gu, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const element = (text: string) => `<w:t xml:space="preserve">${text.split("\n").join('</w:t><w:br/><w:t xml:space="preserve">')}</w:t>`;

type Values = Partial<Record<string, string>>;

/** Puts the values into the first piece of each {{word}}, so they look like the word looked. */
function fillXml(xml: string, values: Values) {
  const changes: Piece[] = [];
  for (const group of paragraphs(xml)) {
    const whole = group.map(({ text }) => text).join("");
    const matches = [...whole.matchAll(WORD)];
    if (matches.length === 0) continue;
    let start = 0;
    for (const piece of group) {
      const end = start + piece.text.length;
      let text = "";
      let at = start;
      for (const match of matches) {
        const [first, last] = [match.index, match.index + match[0].length];
        if (last <= at || first >= end) continue;
        if (first >= at) text += whole.slice(at, first) + escape(values[match[1]!.toLowerCase()] ?? "");
        at = Math.min(last, end);
      }
      text += whole.slice(at, end);
      if (text !== piece.text) changes.push({ ...piece, text });
      start = end;
    }
  }
  return changes.reduceRight((result, { from, to, text }) => result.slice(0, from) + element(text) + result.slice(to), xml);
}

/** Hidden numbers must be different in every copy, or Word calls the file damaged. */
function renumber(xml: string) {
  let next = 0;
  return xml
    .replace(/ w14:(?:paraId|textId)="[^"]*"/g, "")
    .replace(/<w:bookmark(?:Start|End)[^>]*\/>/g, "")
    .replace(/(<wp:docPr [^>]*?\bid=")\d+(")/g, (_all, before: string, after: string) => `${before}${++next}${after}`);
}

/** One page after the other. Each copy ends its own section, so all have the same margins and headers. */
function repeat(xml: string, copies: Values[]) {
  const body = /^([\s\S]*?<w:body[^>]*>)([\s\S]*)(<w:sectPr[\s\S]*<\/w:sectPr>)\s*<\/w:body>([\s\S]*)$/.exec(xml);
  if (!body) throw new UserError(NOT_WORD);
  const [, before, content, section, after] = body as unknown as [string, string, string, string, string];
  const pageEnd = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>${section}</w:pPr></w:p>`;
  const pages = copies.map((values) => fillXml(content, values)).join(pageEnd);
  return renumber(`${before}${pages}${section}</w:body>${after}`);
}

type Options = { values: Values; copies?: Values[]; topMargin: number | null };

/** Fills the file once, or once for each of the copies. The top margin is in millimetres. */
export function fillWordFile(file: Uint8Array, { values, copies, topMargin }: Options) {
  const parts = unpack(file);
  for (const name of textParts(parts)) {
    let xml = strFromU8(parts[name]!);
    if (name === MAIN && topMargin !== null) {
      const twips = Math.round((topMargin / 25.4) * 1440);
      xml = xml.replace(/<w:pgMar [^>]*>/g, (margins) => margins.replace(/ w:top="[^"]*"/, ` w:top="${twips}"`));
    }
    xml = name === MAIN && copies ? repeat(xml, copies.map((copy) => ({ ...values, ...copy }))) : fillXml(xml, values);
    parts[name] = strToU8(xml);
  }
  return zipSync(parts);
}
