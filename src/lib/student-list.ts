import { z } from "zod";

/** Rows of text, exactly as they stand in the spreadsheet. */
export type RawTable = string[][];
export type Columns = { headerRow: number; studentId: number | null; name: number | null; section: number | null };

export const cleanLine = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
export const latinDigits = (text: string) => text.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));

export const studentSchema = z.object({
  studentId: z
    .string()
    .transform((text) => latinDigits(text.normalize("NFKC")).replace(/\s+/g, "").toUpperCase())
    .pipe(
      z
        .string()
        .min(1, "The student ID is missing.")
        .regex(/^[A-Z0-9][A-Z0-9./-]{2,29}$/, "The student ID must have 3 to 30 letters, digits, dots, dashes or slashes."),
    ),
  name: z
    .string()
    .transform(cleanLine)
    .pipe(z.string().min(1, "The name is missing.").max(120, "The name is longer than 120 characters.")),
  section: z
    .string()
    .transform(cleanLine)
    .pipe(z.string().max(20, "The section is longer than 20 characters."))
    .transform((text) => text || null),
});
export type Student = z.output<typeof studentSchema>;

const HEADERS = {
  studentId: [/^(student|std|class)?\s*(id|roll|registration|reg)\s*(no|number|#)?\.?$/, /^student\s*(id|roll)/, /আইডি|রোল/],
  name: [/^(student'?s?|full)?\s*name(\s*of\s*(the\s*)?students?)?$/, /^student'?s?\s*(full\s*)?name/, /^নাম/],
  section: [/^sec(tion)?\.?$/, /সেকশন|শাখা/],
};

function findColumn(row: string[], patterns: RegExp[]) {
  const titles = row.map((cell) => cleanLine(cell).toLowerCase().replaceAll("’", "'"));
  for (const pattern of patterns) {
    const index = titles.findIndex((title) => pattern.test(title));
    if (index >= 0) return index;
  }
  return null;
}

/** Suggests which columns to use. The person can always choose others. */
export function guessColumns(table: RawTable): Columns {
  const guesses = table.slice(0, 20).map((row, headerRow) => ({
    headerRow,
    studentId: findColumn(row, HEADERS.studentId),
    name: findColumn(row, HEADERS.name),
    section: findColumn(row, HEADERS.section),
  }));
  return (
    guesses.find((guess) => guess.studentId !== null && guess.name !== null) ??
    guesses.find((guess) => guess.studentId !== null || guess.name !== null) ?? {
      headerRow: 0,
      studentId: null,
      name: null,
      section: null,
    }
  );
}

export type RowProblem = { row: number; kind: "error" | "repeat"; text: string };

/** Checks every row below the header. Row numbers match the ones shown in Excel. */
export function sortRows(table: RawTable, columns: Columns): { students: Student[]; problems: RowProblem[] } {
  const cell = (row: string[], column: number | null) => (column === null ? "" : (row[column] ?? ""));
  const problems: RowProblem[] = [];
  const byId = new Map<string, { row: number; student: Student }[]>();

  table.forEach((cells, index) => {
    const values = {
      studentId: cell(cells, columns.studentId),
      name: cell(cells, columns.name),
      section: cell(cells, columns.section),
    };
    if (index <= columns.headerRow || !(values.studentId.trim() || values.name.trim())) return;
    const row = index + 1;
    const result = studentSchema.safeParse(values);
    if (!result.success) {
      problems.push({ row, kind: "error", text: result.error.issues.map((issue) => issue.message).join(" ") });
      return;
    }
    byId.set(result.data.studentId, [...(byId.get(result.data.studentId) ?? []), { row, student: result.data }]);
  });

  const students: Student[] = [];
  for (const [studentId, entries] of byId) {
    const [first, ...others] = entries;
    const same = others.every(({ student }) => student.name === first!.student.name);
    if (same) {
      students.push(first!.student);
      problems.push(...others.map(({ row }) => ({ row, kind: "repeat" as const, text: `${studentId} is repeated. The first row is used.` })));
    } else {
      const rows = entries.map(({ row }) => row).join(", ");
      problems.push(
        ...entries.map(({ row }) => ({ row, kind: "error" as const, text: `${studentId} has different names in rows ${rows}. None of them is saved.` })),
      );
    }
  }
  return { students, problems: problems.sort((a, b) => a.row - b.row) };
}
