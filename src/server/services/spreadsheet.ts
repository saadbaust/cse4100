import "server-only";
import { unzipSync } from "fflate";
import { readSheet } from "read-excel-file/node";
import type { RawTable } from "@/lib/student-list";

const MAX_BYTES = 2_000_000;
/** A small file can unpack to a huge one, which would stop the server. */
const MAX_UNPACKED = 50_000_000;
const MAX_ROWS = 2000;
const MAX_COLUMNS = 50;

export type SpreadsheetResult = { ok: true; table: RawTable } | { ok: false; message: string };

function refuse(message: string): SpreadsheetResult {
  return { ok: false, message };
}

/** Reads only the sizes, without unpacking anything. */
function unpackedSize(bytes: Uint8Array) {
  let total = 0;
  unzipSync(bytes, {
    filter: ({ originalSize }) => {
      total += originalSize;
      return false;
    },
  });
  return total;
}

/** Reads the first sheet of an Excel or CSV file as plain text. */
export async function readSpreadsheet(fileName: string, bytes: Buffer): Promise<SpreadsheetResult> {
  if (bytes.length > MAX_BYTES) return refuse("The file is larger than 2 MB. Keep only the student list in it.");
  if (bytes.length === 0) return refuse("The file is empty.");

  let table: RawTable;
  if (/\.xlsx$/i.test(fileName)) {
    if (bytes.toString("latin1", 0, 2) !== "PK") {
      return refuse("This is not a real Excel file. Open it in Excel and save it again as .xlsx.");
    }
    try {
      if (unpackedSize(bytes) > MAX_UNPACKED) return refuse("There is too much in this Excel file. Copy only the student list to a new file.");
      const rows = await readSheet(bytes);
      table = rows.map((row) => row.map((cell) => (cell instanceof Date ? cell.toISOString() : String(cell ?? ""))));
    } catch {
      return refuse("The Excel file is damaged or protected by a password. Open it in Excel and save it again as .xlsx.");
    }
  } else if (/\.csv$/i.test(fileName)) {
    try {
      table = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return refuse("The letters in this CSV file can't be read. In Excel, choose Save As, then “CSV UTF-8”.");
    }
  } else {
    return refuse("Please choose an .xlsx or .csv file. In Excel, choose Save As to change the type.");
  }

  if (!table.some((row) => row.some((cell) => cell.trim()))) return refuse("The first sheet of the file is empty.");
  if (table.length > MAX_ROWS) return refuse("The file has more than 2000 rows. Keep only this semester's students.");
  return { ok: true, table: table.map((row) => row.slice(0, MAX_COLUMNS)) };
}

function parseCsv(text: string): RawTable {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  // Excel uses semicolons or tabs in some countries.
  const count = (separator: string) => firstLine.split(separator).length;
  const separator = [",", ";", "\t"].reduce((best, next) => (count(next) > count(best) ? next : best));

  const table: RawTable = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      table.push([...row, cell]);
      row = [];
      cell = "";
    } else if (char !== "\r" || text[i + 1] !== "\n") cell += char;
  }
  if (cell || row.length) table.push([...row, cell]);
  return table;
}
