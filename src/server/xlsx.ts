import "server-only";
import { strToU8, zipSync } from "fflate";

export const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Value = string | number | null;
/** Colours are written like "e2e8f0". */
export type Look = { bold?: boolean; center?: boolean; fill?: string; color?: string; lines?: boolean };
type Cell = Value | { value: Value; look: Look };
/** One text over the whole width, above the rows that belong together. */
type Band = { band: string; look: Look };
export type Sheet = {
  name: string;
  columns: string[];
  rows: (Cell[] | Band)[];
  /** The look of the first row and of all cells without their own look. */
  head?: Look;
  body?: Look;
  /** Shows the arrows for sorting and filtering. It is not for sheets with bands. */
  filter?: boolean;
};

const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const DOCUMENT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const xml = (content: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${content}`);
/** An Excel cell holds at most 32,767 letters, and no hidden characters. */
const escape = (text: string) =>
  text
    .slice(0, 32_000)
    .toWellFormed()
    .replace(/[^\P{Cc}\n\t]/gu, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** Text is saved as plain text, so a name that starts with "=" can never become a formula. */
function cell(value: Value, style: number) {
  if (value === null || value === "") return `<c s="${style}"/>`;
  if (typeof value === "number") return `<c s="${style}"><v>${value}</v></c>`;
  return `<c s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
}

/** Numbers every look that is used, because cells name their look by its number. */
function collectLooks() {
  const looks = new Map<string, Look>([["{}", {}]]);
  return {
    number(look: Look) {
      const key = JSON.stringify(look);
      if (!looks.has(key)) looks.set(key, look);
      return [...looks.keys()].indexOf(key);
    },
    xml() {
      const all = [...looks.values()];
      const each = (write: (look: Look, index: number) => string) => all.map(write).join("");
      const side = (name: string) => `<${name} style="thin"><color rgb="FFCBD5E1"/></${name}>`;
      return xml(
        `<styleSheet xmlns="${MAIN}"><fonts count="${all.length}">${each(({ bold, color }) => `<font>${bold ? "<b/>" : ""}<sz val="11"/>${color ? `<color rgb="FF${color}"/>` : ""}<name val="Calibri"/></font>`)}</fonts><fills count="${all.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${each(({ fill }) => `<fill>${fill ? `<patternFill patternType="solid"><fgColor rgb="FF${fill}"/></patternFill>` : '<patternFill patternType="none"/>'}</fill>`)}</fills><borders count="2"><border/><border>${["left", "right", "top", "bottom"].map(side).join("")}</border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${all.length}">${each(({ center, lines }, index) => `<xf fontId="${index}" fillId="${index + 2}" borderId="${lines ? 1 : 0}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${center ? ' applyAlignment="1"><alignment horizontal="center"/></xf>' : "/>"}`)}</cellXfs></styleSheet>`,
      );
    },
  };
}
type Looks = ReturnType<typeof collectLooks>;

const columnLetter = (index: number): string => (index < 26 ? "" : columnLetter(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));
const valueOf = (item: Cell | undefined) => (item !== null && typeof item === "object" ? item.value : (item ?? null));

function sheetXml({ columns, rows, head = { bold: true }, body = {}, filter }: Sheet, looks: Looks) {
  const widths = columns.map((title, index) => {
    const longest = Math.max(title.length, ...rows.map((row) => ("band" in row ? 0 : String(valueOf(row[index]) ?? "").length)));
    return `<col min="${index + 1}" max="${index + 1}" width="${Math.min(60, longest + (filter ? 5 : 3))}" customWidth="1"/>`;
  });
  const last = columnLetter(columns.length - 1);
  const line = (row: Cell[], look: Look) =>
    `<row>${row.map((item) => cell(valueOf(item), looks.number(item !== null && typeof item === "object" ? item.look : look))).join("")}</row>`;
  const lines = rows.map((row) => ("band" in row ? line(columns.map((_, index) => (index === 0 ? row.band : null)), row.look) : line(row, body)));
  const bands = rows.flatMap((row, index) => ("band" in row ? [`<mergeCell ref="A${index + 2}:${last}${index + 2}"/>`] : []));
  const end = [
    filter && `<autoFilter ref="A1:${last}${rows.length + 1}"/>`,
    bands.length > 0 && `<mergeCells count="${bands.length}">${bands.join("")}</mergeCells>`,
    // On paper, all columns fit on the width of an A4 page.
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" fitToHeight="0"/>',
    // Student IDs are text on purpose: Excel would round the last digits of a long number.
    `<ignoredErrors><ignoredError sqref="A1:${last}${rows.length + 1}" numberStoredAsText="1"/></ignoredErrors>`,
  ].filter(Boolean);
  // The first row stays in sight while scrolling.
  const view = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
  return xml(
    `<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${view}<cols>${widths.join("")}</cols><sheetData>${line(columns, head)}${lines.join("")}</sheetData>${end.join("")}</worksheet>`,
  );
}

export function makeWorkbook(sheets: Sheet[]) {
  const each = (write: (n: number, sheet: Sheet) => string) => sheets.map((sheet, index) => write(index + 1, sheet)).join("");
  const looks = collectLooks();
  const pages = Object.fromEntries(sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet, looks)]));
  return zipSync({
    "[Content_Types].xml": xml(
      `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
    ),
    "_rels/.rels": xml(
      `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="r1" Type="${DOCUMENT}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/_rels/workbook.xml.rels": xml(
      `<Relationships xmlns="${PACKAGE}/relationships">${each((n) => `<Relationship Id="r${n}" Type="${DOCUMENT}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="styles" Type="${DOCUMENT}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": xml(
      `<workbook xmlns="${MAIN}" xmlns:r="${DOCUMENT}"><sheets>${each((n, { name }) => `<sheet name="${escape(name)}" sheetId="${n}" r:id="r${n}"/>`)}</sheets></workbook>`,
    ),
    "xl/styles.xml": looks.xml(),
    ...pages,
  });
}
