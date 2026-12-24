import { z } from "zod";
import { cleanLine } from "./student-list";

const teamWords = ["date", "group", "company", "address", "contact", "designation", "start", "end"] as const;

const signers = ["teacher", "teacher_title", "head", "head_title"] as const;

export const FORMS = {
  letter: {
    title: "Application letter",
    hint: "One for each team, printed on the pad. Word file with {{students}} where the names belong.",
    button: "Application letter",
    words: ["students", ...signers, ...teamWords],
    needs: "students",
  },
  marks: {
    title: "Mark sheet",
    hint: "One for each student, printed on the pad. Word file with {{student}} where the name belongs.",
    button: "Mark sheets, one for each student",
    words: ["student", "student_id", "semester", "course_title", "course_code", "coordinator", "coordinator_title", ...teamWords],
    needs: "student",
  },
  rubrics: {
    title: "Rubrics page",
    hint: "The same for everyone, printed on normal paper. Word or PDF file. The app does not change it.",
    button: "Rubrics page",
    words: [],
    needs: null,
  },
} as const;

export type FormKind = keyof typeof FORMS;
export const FORM_KINDS = Object.keys(FORMS) as FormKind[];
export const formKindSchema = z.enum(["letter", "marks", "rubrics"]);

const optional = (max: number, tooLong: string) =>
  z.string().transform((text) => cleanLine(text) || null).refine((text) => (text?.length ?? 0) <= max, tooLong);

/** A name and a designation, as printed under the letter. Empty fields are allowed. */
export const signerSchema = z.object({
  name: optional(120, "The name is too long."),
  title: optional(120, "The designation is too long."),
});
export type Signer = z.output<typeof signerSchema>;
