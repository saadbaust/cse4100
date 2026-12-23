import { z } from "zod";
import { cleanLine } from "./student-list";

/** One line of text without hidden characters. Line breaks could add lines to an email header later. */
export const line = (missing: string, max: number, tooLong: string) =>
  z
    .string()
    .transform((text) => cleanLine(text.replace(/[\p{Cc}\u200B\u202A-\u202E\u2066-\u2069]/gu, " ")))
    .pipe(z.string().min(1, missing).max(max, tooLong));

export const PHONE = /^\+?[0-9][0-9 ()-]{5,24}$/;

export const phone = (whose: string) =>
  z.string().trim().regex(PHONE, `Enter ${whose} phone number with digits only, such as +880 1XXX XXXXXX.`);

/** People type "example.com". Only normal web addresses are accepted, so a link can never run a script. */
export const website = z
  .string()
  .trim()
  .max(200, "The website address is too long.")
  .transform((text, context) => {
    if (!text) return null;
    const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url && ["https:", "http:"].includes(url.protocol) && /\.[^.]{2,}$/.test(url.hostname) && !url.username) return url.href;
    context.addIssue({ code: "custom", message: "Enter a website address such as www.example.com, or leave it empty." });
    return z.NEVER;
  });

const FREE_EMAIL = /@((gmail|googlemail|hotmail|outlook|live|msn|icloud|me|aol|ymail|rocketmail|gmx|zohomail|yandex|mail)\.[a-z.]+|yahoo\.[a-z.]+|proton(mail)?\.[a-z]+|pm\.me)$/i;

/** Real companies mostly write from their own address. */
export const usesFreeEmail = (email: string) => FREE_EMAIL.test(email);
