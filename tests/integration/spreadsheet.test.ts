import { describe, expect, it } from "vitest";
import { readSpreadsheet } from "@/server/services/spreadsheet";
import { makeXlsx } from "../support/xlsx";

const read = (name: string, bytes: Uint8Array | string) => readSpreadsheet(name, Buffer.from(bytes));

describe("readSpreadsheet", () => {
  it("reads Excel files, keeping long numbers and empty rows", async () => {
    const result = await read("list.xlsx", makeXlsx([["ID", "Name"], [], [210201001, "রহিম"]]));
    expect(result).toEqual({ ok: true, table: [["ID", "Name"], ["", ""], ["210201001", "রহিম"]] });
  });

  it("reads CSV files with quotes, commas, line breaks and a byte mark", async () => {
    const result = await read("list.csv", '\uFEFFID,Name\r\n0101,"Doe, ""J"""\r\n0102,"Two\nlines"\r\n');
    expect(result).toEqual({ ok: true, table: [["ID", "Name"], ["0101", 'Doe, "J"'], ["0102", "Two\nlines"]] });
    expect(await read("list.csv", "ID;Name\n1;A")).toEqual({ ok: true, table: [["ID", "Name"], ["1", "A"]] });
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
