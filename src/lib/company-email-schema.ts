import { z } from "zod";
import { EMAIL_WORDS, WORD } from "./company-email";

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
