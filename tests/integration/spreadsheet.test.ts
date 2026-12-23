import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { guessColumns, sortRows } from "@/lib/student-list";
import { readSpreadsheet } from "@/server/services/spreadsheet";
import { makeUniversityList, makeXlsx } from "../support/xlsx";

const read = (name: string, bytes: Uint8Array | string) => readSpreadsheet(name, Buffer.from(bytes));

describe("readSpreadsheet", () => {
  it("reads Excel files, keeping long numbers and empty rows", async () => {
    const result = await read("list.xlsx", makeXlsx([["ID", "Name"], [], [210201001, "রহিম"]]));
    expect(result).toEqual({ ok: true, table: [["ID", "Name"], ["", ""], ["210201001", "রহিম"]] });
  });

  it("takes only the ID, name and section from the university's wide list", async () => {
    const result = await read("list.xlsx", makeUniversityList(74));
    if (!result.ok) throw new Error(result.message);
    const columns = guessColumns(result.table);
    expect(columns).toEqual({ headerRow: 3, studentId: 1, name: 4, section: 9 });
    const { students, problems } = sortRows(result.table, columns);
    expect(problems).toEqual([]);
    expect(students).toHaveLength(74);
    // All 16 digits must survive. As a number, Excel would round the last one.
    expect(students[0]).toEqual({ studentId: "9900000000000001", name: "INVENTED STUDENT 1", section: "A" });
  });

  it("reads CSV files with quotes, commas, line breaks and a byte mark", async () => {
    const result = await read("list.csv", '\uFEFFID,Name\r\n0101,"Doe, ""J"""\r\n0102,"Two\nlines"\r\n');
    expect(result).toEqual({ ok: true, table: [["ID", "Name"], ["0101", 'Doe, "J"'], ["0102", "Two\nlines"]] });
    expect(await read("list.csv", "ID;Name\n1;A")).toEqual({ ok: true, table: [["ID", "Name"], ["1", "A"]] });
  });

  it("refuses a small file that would unpack to a huge one", async () => {
    const bomb = zipSync({ "xl/worksheets/sheet1.xml": new Uint8Array(60_000_000) }, { level: 9 });
    expect(bomb.length).toBeLessThan(2_000_000);
    expect(await read("list.xlsx", bomb)).toEqual({ ok: false, message: expect.stringContaining("too much") });
  });

  it("explains files it can't use", async () => {
    const message = async (name: string, bytes: Uint8Array | string) => {
      const result = await read(name, bytes);
      return result.ok ? "accepted" : result.message;
    };
    expect(await message("old.xls", "x")).toContain(".xlsx");
    expect(await message("fake.xlsx", "MZ this is a program")).toContain("not a real Excel file");
    expect(await message("broken.xlsx", "PK\u0003\u0004 broken")).toContain("damaged");
    expect(await message("empty.csv", "")).toContain("empty");
    expect(await message("bangla.csv", new Uint8Array([73, 68, 10, 0xff, 0xfe, 0x80]))).toContain("CSV UTF-8");
    expect(await message("big.csv", "1,2\n".repeat(3000))).toContain("2000 rows");
    expect(await message("huge.csv", "x".repeat(2_100_000))).toContain("2 MB");
  });
});
