/** What people may upload. */
export const FILE_TYPES = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG" } as const;
export type FileType = keyof typeof FILE_TYPES;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/** Makes a file or folder name safe on every computer. */
export function cleanName(text: string, maxLength = 80) {
  const clean = text
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+/, "");
  return [...clean].slice(0, maxLength).join("").replace(/[\s.]+$/, "") || "Unnamed";
}

/** Looks at the content, because a name or a type sent by a browser can be wrong. */
export function realFileType(start: Uint8Array): FileType | null {
  const begins = (...bytes: number[]) => bytes.every((byte, index) => start[index] === byte);
  if (begins(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (begins(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (begins(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}
