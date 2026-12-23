import { describe, expect, it } from "vitest";
import { guessColumns, type RawTable, studentSchema, sortRows } from "@/lib/student-list";

const parse = (studentId: string, name: string, section = "") => studentSchema.safeParse({ studentId, name, section });

describe("studentSchema", () => {
  it("cleans IDs and names", () => {
    expect(parse(" 2102 01-001 ", "  Invented   Person ", " a ").data).toEqual({
      studentId: "210201-001",
      name: "Invented Person",
      section: "a",
    });
    expect(parse("২১০২০১০০১", "রহিম উদ্দিন").data?.studentId).toBe("210201001");
    expect(parse("cse-17a", "O'Brien d’Souza").data).toMatchObject({ studentId: "CSE-17A", name: "O'Brien d’Souza" });
    expect(parse("210201001", "Name").data?.section).toBeNull();
  });

  it("refuses missing, strange and very long values", () => {
    for (const [id, name] of [
      ["", "Name"],
      ["12", "Name"],
      ["210201001", ""],
      ["210201001", "x".repeat(121)],
      ["<b>1</b>", "Name"],
      ["1".repeat(31), "Name"],
    ] as const) {
      expect(parse(id, name).success, `${id}|${name}`).toBe(false);
    }
  });
});

describe("guessColumns", () => {
  it("finds the header below title rows, in any order", () => {
    const table: RawTable = [
      ["Invented Department"],
      [],
      ["SL", "Student's Name", "Student ID", "Sec"],
      ["1", "A", "210201001", "A"],
    ];
    expect(guessColumns(table)).toEqual({ headerRow: 2, studentId: 2, name: 1, section: 3 });
  });

  it("does not confuse other columns with the ID or the name", () => {
    expect(guessColumns([["Email ID", "Roll No", "Father's Name", "Full Name"]])).toMatchObject({ studentId: 1, name: 3 });
    expect(guessColumns([["Alpha", "Beta"], ["1", "2"]])).toEqual({ headerRow: 0, studentId: null, name: null, section: null });
  });
});

describe("sortRows", () => {
  const columns = { headerRow: 0, studentId: 0, name: 1, section: null };

  it("separates good rows, repeats, conflicts and errors, with the row numbers seen in Excel", () => {
    const result = sortRows(
      [["ID", "Name"], ["101", "A"], [], ["101", "A"], ["102", "B"], ["102", "Other"], ["", "No ID"], ["103", "C"]],
      columns,
    );
    expect(result.students.map((s) => s.studentId)).toEqual(["101", "103"]);
    expect(result.problems.map((p) => [p.row, p.kind])).toEqual([
      [4, "repeat"],
      [5, "error"],
      [6, "error"],
      [7, "error"],
    ]);
  });
});
