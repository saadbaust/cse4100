// A small Gmail that keeps what was sent. It refuses what the real one refuses.
import type { IncomingMessage, ServerResponse } from "node:http";

const SCOPE = "https://www.googleapis.com/auth/gmail.send";

export const mail = {
  sent: [] as string[],
  revoked: false,
  /** The next request fails like this. "silence" cuts the connection after the email was sent. */
  next: null as null | "silence" | { status: number; reason: string },
};

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Answers for the token address. Returns null when the request is not about email. */
export function emailToken(form: URLSearchParams): [number, object] | null {
  const access = { access_token: "email-access", token_type: "Bearer", expires_in: 3599, scope: `openid ${SCOPE}` };
  if (form.get("refresh_token") === "email-refresh") return mail.revoked ? [400, { error: "invalid_grant" }] : [200, access];
  if (!form.get("code")?.startsWith("email-")) return null;
  mail.revoked = false;
  const idToken = `x.${encode({ sub: "id-of-mail", email: "mail@example.test" })}.x`;
  if (form.get("code") === "email-not-ticked") access.scope = "openid";
  return [200, { ...access, refresh_token: "email-refresh", id_token: idToken }];
}

export function answerGmail(request: IncomingMessage, response: ServerResponse, body: Buffer) {
  const reply = (status: number, content: object) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(content));
  // Only for the browser tests, to look at what was sent.
  if (request.method === "GET") return reply(200, mail.sent);
  if (request.headers.authorization !== "Bearer email-access" || mail.revoked) return reply(401, { error: { message: "", errors: [{ reason: "authError" }] } });
  const next = mail.next;
  mail.next = null;
  if (next && next !== "silence") return reply(next.status, { error: { message: "", errors: [{ reason: next.reason }] } });
  const message = Buffer.from((JSON.parse(body.toString()) as { raw: string }).raw, "base64url").toString();
  if (!/^To: \S+@\S+/m.test(message)) return reply(400, { error: { message: "Invalid To header", errors: [{ reason: "invalidArgument" }] } });
  mail.sent.push(message);
  if (next === "silence") return request.socket.destroy();
  reply(200, { id: String(mail.sent.length), labelIds: ["SENT"] });
}

/** Makes a sent email readable again. */
export function readMail(message: string) {
  const [head = "", content = ""] = message.split("\r\n\r\n");
  const headers = Object.fromEntries(
    head.replace(/\r\n /g, " ").split("\r\n").map((row) => [row.slice(0, row.indexOf(":")), row.slice(row.indexOf(":") + 2)]),
  );
  const words = (text = "") =>
    text.replace(/\?= =\?/g, "?==?").replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_all, part: string) => Buffer.from(part, "base64").toString());
  return {
    from: words(headers.From), to: headers.To, subject: words(headers.Subject),
    body: Buffer.from(content, "base64").toString().replace(/\r\n/g, "\n"), head,
  };
}
