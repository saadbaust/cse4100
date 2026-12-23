import { latinDigits } from "./student-list";

/** "CSE 4100", "cse-4100" and "cse4100" become the same text. */
export const simplifyCode = (code: string) =>
  latinDigits(code.normalize("NFKC"))
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

export const sameCode = (a: string, b: string) => simplifyCode(a) === simplifyCode(b);
