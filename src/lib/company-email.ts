import { z } from "zod";

/** The words a teacher can use in the email to a company, and what they become. */
export const EMAIL_WORDS = {
  contact: "Contact person",
  designation: "Their designation",
  company: "Company",
  address: "Address of the company",
  students: "List of the students",
  group: "Group number",
  start: "First day",
  end: "Last day",
  department: "Department",
  semester: "Semester",
  teacher: "Your name",
  teacher_title: "Your designation",
} as const;
export type EmailWord = keyof typeof EMAIL_WORDS;
export type EmailText = { subject: string; body: string };

/** A neutral text to start with. Teachers write their own. */
export const FIRST_EMAIL: EmailText = {
  subject: "Request for industrial attachment of our students ({{group}})",
  body: `Dear {{contact}},

I am writing on behalf of {{department}}. Our students complete an industrial attachment as part of their degree, and the following students would like to do it at {{company}}:

{{students}}

Planned dates: {{start}} to {{end}}

Could you please reply to this email and tell us if you can accept them?

Thank you for your support.

Kind regards,
{{teacher}}
{{teacher_title}}
{{department}}`,
};

const WORD = /\{\{\s*([^{}]*?)\s*\}\}/g;

const known = (text: string, context: z.RefinementCtx) => {
  for (const [whole, word] of text.matchAll(WORD)) {
    if (!Object.hasOwn(EMAIL_WORDS, word!.toLowerCase())) context.addIssue({ code: "custom", message: `The app does not know ${whole}. Use only the words in the list.` });
  }
};

/** The limit keeps the whole email short enough for the address that opens Gmail. */
export const emailTextSchema = z.object({
  subject: z.string().trim().regex(/^[^\r\n]*$/, "The subject must be one line.").min(1, "Write a subject.").max(200, "The subject is too long.").superRefine(known),
  body: z
    .string()
    .transform((text) => text.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().min(1, "Write the email.").max(3000, "The email is longer than 3000 characters.").superRefine(known)),
});

export function fillEmail({ subject, body }: EmailText, values: Record<EmailWord, string>): EmailText {
  const isEmpty = (word: string) => !values[word.toLowerCase() as EmailWord];
  const fill = (text: string) => text.replace(WORD, (_whole, word: string) => values[word.toLowerCase() as EmailWord] ?? "");
  return {
    subject: fill(subject).replace(/\s+/g, " ").trim(),
    // A line that holds only a missing value, such as a designation, is left out.
    body: fill(body.replace(/^[ \t]*\{\{\s*([^{}]*?)\s*\}\}[ \t]*(?:\n|$)/gm, (line, word: string) => (isEmpty(word) ? "" : line))).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim(),
  };
}

const query = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");

/** Opens a finished draft in the Gmail account of the teacher. Nothing is sent. */
export const gmailAddress = (from: string, to: string, { subject, body }: EmailText) =>
  `https://mail.google.com/mail/?${query({ authuser: from, view: "cm", fs: "1", tf: "1", to, su: subject, body: body.replace(/\n/g, "\r\n") })}`;

/** Opens the draft in the email app of a phone. */
export const mailtoAddress = (to: string, { subject, body }: EmailText) =>
  `mailto:${encodeURIComponent(to).replace("%40", "@")}?${query({ subject, body: body.replace(/\n/g, "\r\n") })}`;
