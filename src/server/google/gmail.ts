import "server-only";
import { z } from "zod";
import { UserError } from "@/server/services/errors";
import { getAccess, NotConnectedError } from "@/server/services/google-connections";

const SEND = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export type Message = { fromName: string; to: string[]; subject: string; body: string };

/** Google did not answer clearly, so the email may have been sent. It must not be sent again without a look. */
export class UnclearError extends UserError {
  constructor() {
    super("Google did not answer clearly, so the email may have been sent. Look in the Sent folder of the email account.");
  }
}

/** Headers may contain plain letters only. Other text is sent in short coded parts. */
function encodeHeader(text: string) {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const parts: string[] = [""];
  for (const letter of text) {
    if (Buffer.byteLength(parts.at(-1)! + letter) > 42) parts.push("");
    parts[parts.length - 1] += letter;
  }
  return parts.map((part) => `=?UTF-8?B?${Buffer.from(part).toString("base64")}?=`).join("\r\n ");
}

export function buildMessage({ fromName, to, subject, body }: Message, from: string) {
  // A line break in a header would let someone add their own headers.
  if ([fromName, subject, from, ...to].some((text) => /[\r\n]/.test(text))) throw new UserError("The email address or the subject is not valid.");
  const plainName = /^[\x20-\x7e]*$/.test(fromName);
  const name = plainName ? `"${fromName.replace(/["\\]/g, "")}"` : encodeHeader(fromName);
  const content = Buffer.from(body.replace(/\n/g, "\r\n")).toString("base64").replace(/.{76}/g, "$&\r\n");
  return [
    `From: ${name} <${from}>`,
    `To: ${to.join(", ")}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    content,
  ].join("\r\n");
}

const errorSchema = z.object({
  error: z.object({ message: z.string().default(""), errors: z.array(z.object({ reason: z.string() })).default([]) }),
});

function explain(status: number, body: unknown) {
  const { message = "", errors = [] } = errorSchema.safeParse(body).data?.error ?? {};
  const reason = errors[0]?.reason ?? "";
  console.error("Gmail refused an email:", status, reason || "no reason");
  if (reason === "accessNotConfigured" || /has not been used|is disabled/.test(message)) {
    return "The Gmail API is turned off in your Google project. Open Google Cloud, search for “Gmail API”, press Enable, wait a few minutes and try again.";
  }
  if (reason === "domainPolicy") return "The administrator of this Google account does not allow apps to send email. Connect another account, or ask the administrator.";
  if (status === 429 || /limitExceeded/i.test(reason)) return "This email account has reached Google's sending limit. Try again later.";
  if (status === 400) return "Google did not accept this email. Check the email address of the receiver.";
  return "Google refused to send this email. A super admin can test the email account in App settings.";
}

/** Tries once. It throws UnclearError when nobody can know if the email was sent, and UserError when it was not sent. */
export async function sendMessage(message: Message) {
  const access = await getAccess("email");
  const raw = Buffer.from(buildMessage(message, access.email)).toString("base64url");
  let response: Response;
  try {
    response = await fetch(SEND, {
      method: "POST",
      headers: { Authorization: `Bearer ${access.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch {
    throw new UnclearError();
  }
  if (response.ok) return;
  if (response.status >= 500) throw new UnclearError();
  if (response.status === 401) {
    access.forget();
    throw new NotConnectedError("email");
  }
  throw new UserError(explain(response.status, await response.json().catch(() => null)));
}
