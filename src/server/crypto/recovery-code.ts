import { createHash, randomInt } from "node:crypto";

// No I, L, O or U, because they are easy to misread.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 25 random characters (125 bits), written in groups of five. */
export function createRecoveryCode() {
  const group = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return Array.from({ length: 5 }, group).join("-");
}

/** Only this hash is stored. The code is too long to guess, so no slow hash is needed. */
export function hashRecoveryCode(code: string) {
  const normalized = code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replaceAll("O", "0")
    .replace(/[IL]/g, "1");
  return createHash("sha256").update(normalized).digest("hex");
}
