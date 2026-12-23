import { strToU8, zipSync } from "fflate";

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const xml = (content: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${content}`);
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const DOCUMENT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SHEET = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const TYPES = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** Builds a small Excel file from invented data, so that no real file is kept in the repository. */
export function makeXlsx(rows: (string | number)[][]) {
  const cells = (row: (string | number)[], r: number) =>
    row
      .map((value, c) => {
        const place = `${String.fromCharCode(65 + c)}${r + 1}`;
        return typeof value === "number"
          ? `<c r="${place}"><v>${value}</v></c>`
          : `<c r="${place}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
      })
      .join("");
  const data = rows.map((row, r) => (row.length ? `<row r="${r + 1}">${cells(row, r)}</row>` : "")).join("");
  const relation = (type: string, target: string) =>
    xml(`<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="r1" Type="${DOCUMENT}/${type}" Target="${target}"/></Relationships>`);
  return zipSync({
    "[Content_Types].xml": xml(
      `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPES}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPES}.worksheet+xml"/></Types>`,
    ),
    "_rels/.rels": relation("officeDocument", "xl/workbook.xml"),
    "xl/_rels/workbook.xml.rels": relation("worksheet", "worksheets/sheet1.xml"),
    "xl/workbook.xml": xml(
      `<workbook xmlns="${SHEET}" xmlns:r="${DOCUMENT}"><sheets><sheet name="List" sheetId="1" r:id="r1"/></sheets></workbook>`,
    ),
    "xl/worksheets/sheet1.xml": xml(`<worksheet xmlns="${SHEET}"><sheetData>${data}</sheetData></worksheet>`),
  });
}
