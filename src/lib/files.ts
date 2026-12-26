/** What people may upload. */
export const FILE_TYPES = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX" } as const;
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

/** "Industrial-Training-Database-2027-01-05": the project, what is inside, and the day, without spaces and underscores. */
export function zipName(project: string, content: string, day: string) {
  const words = cleanName(project).replace(/[\s_-]+/g, "-").replace(/^-|-$/g, "");
  return `${words || "App"}-${content}-${day}`;
}

/** What a browser may show by itself. Everything else is only saved. */
export const isViewable = (type: string) => ["application/pdf", "image/jpeg", "image/png"].includes(type);

const EXTENSIONS: Record<string, FileType> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Some phones don't say what a file is. Then its ending has to do. */
export const typeOf = ({ name, type }: { name: string; type: string }) => type || EXTENSIONS[name.split(".").pop()!.toLowerCase()] || "";

/** The end of a PowerPoint file lists everything inside it. Files with macros are refused. */
export function isPowerPoint(start: Uint8Array, end: string) {
  const isZip = start[0] === 0x50 && start[1] === 0x4b && start[2] === 0x03 && start[3] === 0x04;
  return isZip && end.includes("ppt/presentation.xml") && !end.includes("vbaProject.bin");
}

/** Looks at the content, because a name or a type sent by a browser can be wrong. */
export function realFileType(start: Uint8Array): FileType | null {
  const begins = (...bytes: number[]) => bytes.every((byte, index) => start[index] === byte);
  if (begins(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (begins(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (begins(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}
