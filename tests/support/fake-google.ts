// Loaded before the app starts (node --import). It answers for Google's servers
// at the network level, so the app itself contains no test login.
import { generateKeyPairSync, sign } from "node:crypto";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { answerDrive, driveToken } from "./fake-drive.ts";
import { answerGmail, emailToken } from "./fake-gmail.ts";
import { client } from "./invented.ts";

const HOSTS = new Set(["accounts.google.com", "oauth2.googleapis.com", "www.googleapis.com", "gmail.googleapis.com"]);
const ISSUER = "https://accounts.google.com";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function idToken(person: object) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: ISSUER, aud: client.clientId, iat: now, exp: now + 3600, ...person };
  const content = `${encode({ alg: "RS256", kid: "fake", typ: "JWT" })}.${encode(claims)}`;
  return `${content}.${sign("sha256", Buffer.from(content), privateKey).toString("base64url")}`;
}

function exchangeCode(form: URLSearchParams, authorization: string | undefined): [number, object] {
  const basic = authorization?.startsWith("Basic ")
    ? Buffer.from(authorization.slice(6), "base64").toString().split(":").map(decodeURIComponent)
    : [];
  const id = form.get("client_id") ?? basic[0];
  const secret = form.get("client_secret") ?? basic[1];
  const credentialsAreRight = id === client.clientId && secret === client.clientSecret;
  if (form.get("grant_type") === "refresh_token") return (credentialsAreRight && (emailToken(form) ?? driveToken(form))) || [401, { error: "invalid_client" }];
  // Like the real Google, this check comes before the Client ID is looked at.
  const returnAddress = new URL(form.get("redirect_uri") ?? "http://missing.invalid");
  if (returnAddress.hostname.endsWith(".invalid")) return [400, { error: "invalid_request" }];
  if (!credentialsAreRight) return [401, { error: "invalid_client" }];
  if (returnAddress.pathname === "/api/google/callback") return emailToken(form) ?? driveToken(form) ?? [400, { error: "invalid_grant" }];
  if (returnAddress.pathname !== "/api/auth/callback/google") return [400, { error: "redirect_uri_mismatch" }];
  try {
    const person = JSON.parse(Buffer.from(form.get("code") ?? "", "base64url").toString()) as object;
    return [200, { access_token: "fake", token_type: "Bearer", expires_in: 3599, id_token: idToken(person) }];
  } catch {
    return [400, { error: "invalid_grant" }];
  }
}

const server = http.createServer(async (request, response) => {
  const reply = (status: number, body: object) =>
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (request.url?.includes("/.well-known/openid-configuration")) {
    return reply(200, {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/o/oauth2/v2/auth`,
      token_endpoint: "https://oauth2.googleapis.com/token",
      jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
      id_token_signing_alg_values_supported: ["RS256"],
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
    });
  }
  if (request.url?.includes("/certs")) {
    return reply(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "fake", alg: "RS256", use: "sig" }] });
  }
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const body = Buffer.concat(parts);
  if (/^\/(upload\/)?drive\//.test(request.url ?? "")) return answerDrive(request, response, body);
  if (request.url?.startsWith("/gmail/")) return answerGmail(request, response, body);
  return reply(...exchangeCode(new URLSearchParams(body.toString()), request.headers.authorization));
});
await new Promise<void>((ready) => server.listen(Number(process.env.FAKE_GOOGLE_PORT ?? 0), "127.0.0.1", ready));
server.unref();
const { port } = server.address() as AddressInfo;
const local = (url: URL) => `http://127.0.0.1:${port}${url.pathname}${url.search}`;

const realRequest = https.request;
https.request = ((url: string | URL, ...rest: never[]) => {
  const target = typeof url === "string" || url instanceof URL ? new URL(url) : null;
  return target && HOSTS.has(target.hostname) ? http.request(local(target), ...rest) : realRequest(url, ...rest);
}) as typeof https.request;

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const target = new URL(input instanceof Request ? input.url : input);
  return HOSTS.has(target.hostname) ? realFetch(local(target), init) : realFetch(input, init);
};
