const DATA_FILE =
  /\.(xlsx?|xlsm|ods|csv|tsv|pdf|docx?|dump|bak|db|sqlite3?|pem|key|zip|gz)$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|heic|heif|avif|svg|ico|bmp|tiff?)$/i;
const SECRET_FILE = /(^|\/)(\.env[^/]*|client_secret[^/]*\.json)$/i;

/** The empty forms, which the owner made public (docs/DECISIONS.md, 128). Every other Word file stays forbidden. */
export const PUBLIC_FORMS = ["forms/1-Application-Letter.docx", "forms/2-Mark-Sheet.docx", "forms/3-Rubrics-Page.docx"];

/** Files that must never be in this public repository (docs/SPEC.md, 4A). */
export function findForbiddenFiles(files: string[]): string[] {
  return files.filter((file) => !PUBLIC_FORMS.includes(file)).filter(
    (file) =>
      DATA_FILE.test(file) ||
      SECRET_FILE.test(file) ||
      (IMAGE_FILE.test(file) && !file.startsWith("public/placeholder/")) ||
      (/\.sql$/i.test(file) && !file.startsWith("drizzle/")),
  );
}

/** Migrations change structure only. */
export function insertsData(sql: string): boolean {
  return /^\s*(insert\s+into|copy)\s/im.test(sql);
}
