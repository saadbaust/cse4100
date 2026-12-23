import "server-only";
import { cache } from "react";
import { z } from "zod";
import { type Database, getDb, type Transaction } from "@/server/db";
import { googleCredentials } from "@/server/db/schema";
import { decryptSecret, encryptSecret, UnreadableSecretError } from "@/server/crypto/vault";

const PURPOSE = "google-client-secret";

export const LOGIN_CALLBACK = "/api/auth/callback/google";
export const CONNECT_CALLBACK = "/api/google/callback";

export const googleValuesSchema = z.object({
  clientId: z
    .string()
    .trim()
    .regex(
      /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/,
      "The Client ID should look like 1234-abcd.apps.googleusercontent.com. Copy it again from Google.",
    ),
  clientSecret: z
    .string()
    .trim()
    .min(20, "The Client Secret is too short. Copy it again from Google.")
    .max(200, "The Client Secret is too long. Copy it again from Google.")
    .regex(/^\S+$/, "The Client Secret can't contain spaces."),
});
export type GoogleValues = z.infer<typeof googleValuesSchema>;

export type GoogleCredentials = { state: "missing" } | { state: "unreadable" } | ({ state: "ready" } & GoogleValues);

export async function readGoogleCredentials(db: Database | Transaction): Promise<GoogleCredentials> {
  const [row] = await db.select().from(googleCredentials);
  if (!row) return { state: "missing" };
  try {
    return { state: "ready", clientId: row.clientId, clientSecret: decryptSecret(row.encryptedSecret, PURPOSE) };
  } catch (error) {
    if (error instanceof UnreadableSecretError) return { state: "unreadable" };
    throw error;
  }
}

export const getGoogleCredentials = cache(() => readGoogleCredentials(getDb()));

export async function writeGoogleCredentials(db: Transaction, { clientId, clientSecret }: GoogleValues) {
  const values = { clientId, encryptedSecret: encryptSecret(clientSecret, PURPOSE) };
  await db.insert(googleCredentials).values(values).onConflictDoUpdate({ target: googleCredentials.id, set: values });
}

/**
 * Asks Google to exchange an invented code. Google checks the Client ID and
 * Secret first, so the kind of refusal tells us whether they are right.
 * Returns a message for the person, or null when the values work.
 */
export async function testGoogleValues(
  { clientId, clientSecret }: GoogleValues,
  origin: string,
  callback: string = LOGIN_CALLBACK,
): Promise<string | null> {
  let answer: unknown;
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: "setup-test",
        client_id: clientId,
        client_secret: clientSecret,
        // Google rejects an invented address before it checks anything else.
        redirect_uri: `${origin}${callback}`,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    answer = await response.json();
  } catch {
    return "Google did not answer. Nothing was saved. Wait a minute and try again.";
  }
  const error = z.object({ error: z.string() }).safeParse(answer).data?.error;
  if (error === "invalid_grant") return null;
  if (error === "redirect_uri_mismatch") {
    return `Google does not know this app's address. Add ${origin}${callback} under “Authorized redirect URIs”, save, wait a few minutes and try again.`;
  }
  if (error === "invalid_client" || error === "unauthorized_client") {
    return "Google does not accept this Client ID and Client Secret. Copy both again from the same Google client.";
  }
  console.error("Unexpected answer from Google while testing the login values:", error ?? "no error code");
  return "Google gave an unexpected answer. Check that the client type is “Web application”, then try again.";
}
