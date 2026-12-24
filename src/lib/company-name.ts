const ENDINGS = /\b(limited|ltd|private|pvt|plc|inc|incorporated|llc|company|co|corporation|corp|the)\b/g;

/** "ABC Tech (Pvt.) Ltd." and "abc tech" are probably the same company. */
export function simpleCompanyName(name: string) {
  const words = name.normalize("NFKC").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ");
  return words.replace(ENDINGS, " ").replace(/\s+/g, "") || words.replace(/\s+/g, "");
}
