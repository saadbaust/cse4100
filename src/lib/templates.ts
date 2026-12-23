import { z } from "zod";
import { line } from "./contact";

const teamWords = ["group", "company", "contact", "designation", "students", "dates", "start", "end"] as const;
const senderWords = ["teacher", "teacher_title", "department", "app", "semester"] as const;

/** Neutral texts for a new deployment. A super admin can change them for each semester. */
export const EMAIL_TEMPLATES = {
  company: {
    title: "First email to a company",
    hint: "You see it and can change it before it is sent.",
    words: [...teamWords, ...senderWords],
    subject: "Industrial attachment for our students at {{company}}",
    body: `Dear {{contact}},

I am writing on behalf of {{department}}. Our students complete an industrial attachment as part of their degree, and the following students would like to do it at {{company}}:

{{students}}

Planned dates: {{dates}}

Could you please reply to this email and tell us if you can accept them? If you agree, the students will bring a signed letter and an evaluation form.

Thank you for your support.

Kind regards,
{{teacher}}
{{teacher_title}}
{{department}}`,
  },
  reminder: {
    title: "Reminder to a company",
    hint: "Offered when a company has not answered for 5 days.",
    words: [...teamWords, ...senderWords],
    subject: "Reminder: industrial attachment for our students at {{company}}",
    body: `Dear {{contact}},

A few days ago, I asked if these students could do their industrial attachment at {{company}}:

{{students}}

Planned dates: {{dates}}

I would be grateful for a short reply, also if it is not possible this time.

Kind regards,
{{teacher}}
{{teacher_title}}
{{department}}`,
  },
  approved: {
    title: "To the leader: team approved",
    hint: "Sent by itself when you approve a team.",
    words: ["leader", "group", "company", "link", "department", "app", "semester"],
    subject: "Your team is approved: {{group}}",
    body: `Dear {{leader}},

Your team is approved. You are {{group}}, and your company is {{company}}.

A course teacher now contacts the company. You can follow the progress here:
{{link}}

{{app}}
{{department}}`,
  },
  rejected: {
    title: "To the leader: registration rejected",
    hint: "Sent by itself when you reject a registration.",
    words: ["leader", "company", "reason", "link", "department", "app", "semester"],
    subject: "Please correct your registration",
    body: `Dear {{leader}},

Your registration was not accepted. The reason is:
{{reason}}

Your answers are saved. Please sign in, correct them and send the form again:
{{link}}

{{app}}
{{department}}`,
  },
  documents: {
    title: "To the leader: documents ready",
    hint: "Sent by itself when you mark the documents as ready.",
    words: ["leader", "group", "company", "link", "department", "app", "semester"],
    subject: "Your documents are ready",
    body: `Dear {{leader}},

The signed letter and the evaluation forms of {{group}} for {{company}} are ready. Please collect them from your course teacher.

{{link}}

{{app}}
{{department}}`,
  },
} as const;

export type EmailKind = keyof typeof EMAIL_TEMPLATES;
export const EMAIL_KINDS = Object.keys(EMAIL_TEMPLATES) as EmailKind[];

const WORD = /\{\{\s*([^{}]*?)\s*\}\}/g;

export const findWords = (text: string) => [...new Set([...text.matchAll(WORD)].map(([, word]) => word!.toLowerCase()))];

/** Fills in the words in double brackets. A line that becomes empty is left out. */
export function fillText(text: string, values: Partial<Record<string, string>>) {
  return text
    .split("\n")
    .flatMap((row) => {
      const filled = row.replace(WORD, (_all, word: string) => values[word.toLowerCase()] ?? "");
      return row.trim() !== "" && filled.trim() === "" ? [] : [filled];
    })
    .join("\n");
}

export const subjectSchema = line("Enter the subject.", 200, "The subject is too long.");
export const bodySchema = z
  .string()
  .transform((text) => text.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "").trim())
  .pipe(z.string().min(1, "Write the text of the email.").max(10_000, "The text is too long."));

/** Refuses a word that the app does not know, so that no company ever reads "{{studnts}}". */
export const templateSchema = (kind: EmailKind) =>
  z.object({ subject: subjectSchema, body: bodySchema }).superRefine(({ subject, body }, context) => {
    const known: readonly string[] = EMAIL_TEMPLATES[kind].words;
    const wrong = findWords(`${subject}\n${body}`).find((word) => !known.includes(word));
    if (wrong !== undefined) context.addIssue({ code: "custom", message: `The app does not know {{${wrong}}}. Use only the words in the list.` });
  });

export const NOT_FILLED = "The email still contains words in double brackets. Replace them first.";
export const companyEmailSchema = z
  .object({
    kind: z.enum(["company", "reminder"]),
    teamIds: z.array(z.uuid()).min(1).max(20),
    to: z.string().trim().pipe(z.email("Enter the complete email address of the company.").max(254)),
    subject: subjectSchema,
    body: bodySchema,
  })
  .refine(({ subject, body }) => !/\{\{|\}\}/.test(subject + body), NOT_FILLED);
export type CompanyEmail = z.output<typeof companyEmailSchema>;
