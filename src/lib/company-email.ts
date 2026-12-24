/** The words a teacher can use in the email to a company, and what they become. */
export const EMAIL_WORDS = {
  contact: "Contact person",
  designation: "Designation of the contact",
  company: "Company",
  address: "Address of the company",
  students: "List of the students",
  group: "Group number",
  start: "First day",
  end: "Last day",
  department: "Department",
  semester: "Semester",
  course_title: "Title of the app",
  teacher: "Course teacher",
  teacher_title: "Their designation",
  teacher_phone: "Their phone number",
  teacher_email: "Their email",
} as const;
export type EmailWord = keyof typeof EMAIL_WORDS;
export type EmailText = { subject: string; body: string };

/** A neutral text to start with. Teachers write their own. */
export const FIRST_EMAIL: EmailText = {
  subject: "Request for {{course_title}} of our students ({{group}})",
  body: `To
HR,
{{company}}

I am writing on behalf of {{department}}. Our students complete an industrial attachment as part of their degree, and the following students would like to do it at your company:

{{students}}

Planned dates: {{start}} to {{end}}

Could you please reply to this email and tell us if you can accept them?

Thank you for your support.

Kind regards,
{{teacher}}
{{teacher_title}}
{{department}}
Contact No: {{teacher_phone}}
Email: {{teacher_email}}`,
};

export const WORD = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** A line with one word and nothing else, or with a short label such as "Contact No: {{teacher_phone}}". Without a value, it is left out. */
const LINE = /^[ \t]*(?:[^\n{}:]{1,30}:)?[ \t]*\{\{\s*([^{}]*?)\s*\}\}[ \t]*(?:\n|$)/gm;

export function fillEmail({ subject, body }: EmailText, values: Record<EmailWord, string>): EmailText {
  const isEmpty = (word: string) => !values[word.toLowerCase() as EmailWord];
  const fill = (text: string) => text.replace(WORD, (_whole, word: string) => values[word.toLowerCase() as EmailWord] ?? "");
  return {
    subject: fill(subject).replace(/\s+/g, " ").trim(),
    body: fill(body.replace(LINE, (line, word: string) => (isEmpty(word) ? "" : line))).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim(),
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
