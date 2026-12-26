import { expect, it } from "vitest";
import { cleanName, formatSize, realFileType, zipName } from "@/lib/files";

it("makes names safe for every computer", () => {
  expect(cleanName("  Group 03 -  A/B: <Company>?  ")).toBe("Group 03 - A B Company");
  expect(cleanName("..\\..\\secret.pdf")).toBe("secret.pdf");
  expect(cleanName("রহিম উদ্দিন.pdf")).toBe("রহিম উদ্দিন.pdf");
  expect(cleanName("a\u0000b\u202Ec\n.pdf")).toBe("a b c .pdf");
  expect(cleanName("/ . ")).toBe("Unnamed");
  expect([...cleanName("😀".repeat(100))]).toHaveLength(80);
});

it("recognises files by their content", () => {
  expect(realFileType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
  expect(realFileType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  for (const text of ["", "MZ", "<html>", "PK", "GIF89a"]) expect(realFileType(Buffer.from(text)), text).toBeNull();
});

it("shows sizes in simple units", () => {
  expect([10, 2048, 5 * 1024 ** 2, 14 * 1024 ** 3].map(formatSize)).toEqual(["1 KB", "2 KB", "5.0 MB", "14.0 GB"]);
});

it("names a zip after the project and the day, without spaces and underscores", () => {
  expect(zipName("Industrial Training", "Database", "2027-01-05")).toBe("Industrial-Training-Database-2027-01-05");
  expect(zipName(" My_App  - 2/3: test_ ", "Files", "2027-01-05")).toBe("My-App-2-3-test-Files-2027-01-05");
  expect(zipName("প্রশিক্ষণ", "Files", "2027-01-05")).toBe("প্রশিক্ষণ-Files-2027-01-05");
  expect(zipName("___", "Files", "2027-01-05")).toBe("App-Files-2027-01-05");
});
