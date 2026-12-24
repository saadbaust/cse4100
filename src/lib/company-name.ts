const ENDINGS = /\b(limited|ltd|private|pvt|plc|inc|incorporated|llc|company|co|corporation|corp|the)\b/g;

/** "ABC Tech (Pvt.) Ltd." and "abc tech" are probably the same company. */
export function simpleCompanyName(name: string) {
  const words = name.normalize("NFKC").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ");
  return words.replace(ENDINGS, " ").replace(/\s+/g, "") || words.replace(/\s+/g, "");
}

/** Two spellings of one name. */
export const isSameCompany = (a: string, b: string) => simpleCompanyName(a) === simpleCompanyName(b);

/** Finds the company also in another spelling, but not when it has another name. */
export const isFullCompany = (name: string, full: string[]) => name.trim() !== "" && full.some((other) => isSameCompany(other, name));

/** For teachers: also "ABC Tech Dhaka" when "ABC Tech" is full. It may be another company, so nothing is refused. */
export function mayBeFullCompany(name: string, full: string[]) {
  const simple = simpleCompanyName(name);
  return full.some((other) => {
    const known = simpleCompanyName(other);
    return simple === known || (Math.min(simple.length, known.length) >= 5 && (simple.includes(known) || known.includes(simple)));
  });
}

export const fullCompanyText = (name: string) => `“${name.trim()}” is full and takes no more students. Please choose another company.`;
