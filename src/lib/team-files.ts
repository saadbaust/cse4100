import { z } from "zod";
import { FILE_TYPES, type FileType } from "./files";

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const MB = 1_000_000;

/** What a leader hands in after the visit. One photo is enough to count as done, although more are asked for. */
export const TEAM_FILES = {
  photo: {
    title: "Group photos",
    hint: "3 to 5 photos, taken at the workplace, with your supervisor and the whole team.",
    types: ["image/jpeg", "image/png"],
    accept: "image/jpeg,image/png",
    rule: "JPG or PNG, up to 10 MB each.",
    max: 5,
    megabytes: 10,
  },
  marking: {
    title: "Signed marking",
    hint: "One PDF with the mark sheets of all members, signed by the company.",
    types: ["application/pdf"],
    accept: ".pdf",
    rule: "PDF, up to 20 MB.",
    max: 1,
    megabytes: 20,
  },
  presentation: {
    title: "Presentation",
    hint: "The slides that you will show.",
    types: [PPTX, "application/pdf"],
    accept: ".pptx,.pdf",
    rule: "PowerPoint (.pptx) or PDF, up to 50 MB.",
    max: 1,
    megabytes: 50,
  },
} as const satisfies Record<string, { types: readonly FileType[]; [key: string]: unknown }>;

export type TeamFileKind = keyof typeof TEAM_FILES;
export const TEAM_FILE_KINDS = Object.keys(TEAM_FILES) as TeamFileKind[];
export const teamFileKindSchema = z.enum(["photo", "marking", "presentation"]);

/** Every file gets the same kind of name, whatever it was called before: "Group 03 - Photo 2.jpg". */
export function teamFileName(group: string, kind: TeamFileKind, slot: number, type: string) {
  const { title, max } = TEAM_FILES[kind];
  return `${group} - ${max > 1 ? `Photo ${slot}` : title}.${FILE_TYPES[type as FileType].toLowerCase()}`;
}

/** The titles of what is still missing. */
export const missingFiles = (uploaded: readonly string[]) =>
  TEAM_FILE_KINDS.filter((kind) => !uploaded.includes(kind)).map((kind) => TEAM_FILES[kind].title);

export const maxBytes = (kind: TeamFileKind) => TEAM_FILES[kind].megabytes * MB;
