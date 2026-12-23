const DATA_FILE =
  /\.(xlsx?|xlsm|ods|csv|tsv|pdf|docx?|dump|bak|db|sqlite3?|pem|key|zip|gz)$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|heic|heif|avif|svg|ico|bmp|tiff?)$/i;
const SECRET_FILE = /(^|\/)(\.env[^/]*|client_secret[^/]*\.json)$/i;

/** Files that must never be in this public repository (docs/SPEC.md, 4A). */
export function findForbiddenFiles(files: string[]): string[] {
  return files.filter(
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
