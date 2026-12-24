import { z } from "zod";
import { cleanLine } from "./student-list";

const teamWords = ["date", "group", "company", "address", "contact", "designation", "start", "end"] as const;

const signers = ["teacher", "teacher_title", "head", "head_title"] as const;

/** The empty Word files are in the folder "forms". Only these words are filled in, and a test checks that the files use no others. */
export const FORMS = {
  letter: {
    file: "1-Application-Letter.docx",
    title: "Application letter",
    hint: "One for each team, printed on the pad.",
    button: "Application letter",
    words: ["students", ...signers, ...teamWords],
    needs: "students",
  },
  marks: {
    file: "2-Mark-Sheet.docx",
    title: "Mark sheet",
    hint: "One for each student, printed on the pad.",
    button: "Mark sheets, one for each student",
    words: ["student", "student_id", "semester", "course_title", "course_code", "coordinator", "coordinator_title", ...teamWords],
    needs: "student",
  },
  rubrics: {
    file: "3-Rubrics-Page.docx",
    title: "Rubrics page",
    hint: "The same for everyone, printed on normal paper.",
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
