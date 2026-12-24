type Named = { id: string; name: string };

/** "Winter 2027" becomes "winter-2027". A name with other letters, such as Bangla, keeps the long ID. */
export function semesterAddress({ id, name }: Named) {
  // Splits "é" into "e" and its accent, and drops the accent.
  const plain = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/[^\x20-\x7e]/.test(plain)) return id;
  return plain.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || id;
}

/** The pages of the teachers. The address only names the semester. The server checks who may see it. */
export const semesterPath = (semester: Named) => `/admin/s/${semesterAddress(semester)}`;
/** The settings, for admins. */
export const settingsPath = (semester: Named) => `/admin/semesters/${semesterAddress(semester)}`;
