import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret, encryptSecret, UnreadableSecretError } from "@/server/crypto/vault";
import { getDb } from "@/server/db";
import { googleConnections } from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { CONNECT_CALLBACK, readGoogleCredentials } from "./google-login";

export type Purpose = "drive" | "email";

const purposes = {
  /** The app can see only the files it made itself. */
  drive: {
    name: "Google Drive",
    scope: "https://www.googleapis.com/auth/drive.file",
    alsoAsk: "",
    key: "google-drive-token",
    action: "Connected Google Drive",
  },
  /** The app can send, but it can't read any email. The other two words tell it which account this is. */
  email: {
    name: "The email account",
    scope: "https://www.googleapis.com/auth/gmail.send",
    alsoAsk: "openid email ",
    key: "google-email-token",
    action: "Connected the email account",
  },
} as const;

export class NotConnectedError extends UserError {
  constructor(purpose: Purpose) {
    super(`${purposes[purpose].name} is not connected. A super admin has to connect it again in App settings.`);
  }
}

export const DRIVE_API_OFF =
  "The Google Drive API is turned off in your Google project. Open Google Cloud, search for “Google Drive API”, press Enable, wait a few minutes and try again.";
const GOOGLE_SILENT = "Google did not answer. Wait a minute and try again.";

async function askForToken(values: Record<string, string>) {
  const google = await readGoogleCredentials(getDb());
  if (google.state !== "ready") throw new UserError("The Google login values are missing. A super admin has to save them again.");
  let answer: unknown;
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({ client_id: google.clientId, client_secret: google.clientSecret, ...values }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    answer = await response.json();
  } catch {
    throw new UserError(GOOGLE_SILENT);
  }
  return z
    .object({
      error: z.string().optional(),
      access_token: z.string().optional(),
      refresh_token: z.string().optional(),
      expires_in: z.number().optional(),
      scope: z.string().optional(),
      id_token: z.string().optional(),
    })
    .parse(answer);
}

/** The address of Google's permission page. */
export async function connectAddress(purpose: Purpose, origin: string, state: string) {
  const google = await readGoogleCredentials(getDb());
  if (google.state !== "ready") throw new UserError("Save the Google login values first.");
  const query = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: `${origin}${CONNECT_CALLBACK}`,
    response_type: "code",
    scope: `${purposes[purpose].alsoAsk}${purposes[purpose].scope}`,
    state,
    // Google sends a lasting permission only when it asks for consent again.
    access_type: "offline",
    prompt: "consent select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
}

const aboutSchema = z.object({
  user: z.object({ permissionId: z.string().min(1), emailAddress: z.email() }),
  storageQuota: z.object({ limit: z.string().optional(), usage: z.string().optional() }).optional(),
});

/** Whose Drive it is and how much space is left. */
export async function readAbout(accessToken: string) {
  const response = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress),storageQuota(limit,usage)", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  }).catch(() => {
    throw new UserError(GOOGLE_SILENT);
  });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return aboutSchema.parse(body);
  if (JSON.stringify(body).includes("accessNotConfigured")) {
    throw new UserError(DRIVE_API_OFF);
  }
  throw new UserError(GOOGLE_SILENT);
}

/** Google sent this directly to the server a moment ago, so its signature needs no check. */
function readIdToken(token: string | undefined) {
  const claims: unknown = JSON.parse(Buffer.from(token?.split(".")[1] ?? "", "base64url").toString() || "null");
  const { sub, email } = z.object({ sub: z.string().min(1), email: z.email() }).parse(claims);
  return { accountId: sub, email };
}

/** Finishes the connection after the person has agreed on Google's page. */
export async function saveConnection(purpose: Purpose, code: string, origin: string, userId: string) {
  const answer = await askForToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: `${origin}${CONNECT_CALLBACK}`,
  });
  if (!answer.access_token || !answer.refresh_token) {
    console.error(`${purposes[purpose].name} was not connected:`, answer.error ?? "no lasting permission");
    throw new UserError("Google did not finish the connection. Please press Connect again.");
  }
  if (!answer.scope?.split(" ").includes(purposes[purpose].scope)) {
    throw new UserError("The permission was not ticked on Google's page. Press Connect again and tick it.");
  }
  let account;
  if (purpose === "email") account = readIdToken(answer.id_token);
  else {
    const { user } = await readAbout(answer.access_token);
    account = { accountId: user.permissionId, email: user.emailAddress };
  }
  const values = {
    ...account,
    encryptedToken: encryptSecret(answer.refresh_token, purposes[purpose].key),
    brokenAt: null,
    connectedAt: new Date(),
  };
  await getDb().transaction(async (tx) => {
    await tx
      .insert(googleConnections)
      .values({ purpose, ...values })
      .onConflictDoUpdate({ target: googleConnections.purpose, set: values });
    await logActivity(tx, purposes[purpose].action, userId, { detail: account.email });
  });
}

export type Connection = { state: "missing" } | { state: "broken" | "ready"; email: string; connectedAt: Date };

export const getConnection = cache(async (purpose: Purpose): Promise<Connection> => {
  const [row] = await getDb().select().from(googleConnections).where(eq(googleConnections.purpose, purpose));
  if (!row) return { state: "missing" };
  let readable = !row.brokenAt;
  try {
    decryptSecret(row.encryptedToken, purposes[purpose].key);
  } catch {
    readable = false;
  }
  return { state: readable ? "ready" : "broken", email: row.email, connectedAt: row.connectedAt };
});

export const isDriveReady = async () => (await getConnection("drive")).state === "ready";
export const isEmailReady = async () => (await getConnection("email")).state === "ready";

/** Access tokens last an hour. They are kept in memory only. */
const tokens = new Map<Purpose, { key: string; value: string; until: number }>();

export type Access = { accountId: string; email: string; token: string; forget: () => void };

export async function getAccess(purpose: Purpose): Promise<Access> {
  const [row] = await getDb().select().from(googleConnections).where(eq(googleConnections.purpose, purpose));
  if (!row || row.brokenAt) throw new NotConnectedError(purpose);
  let refreshToken: string;
  try {
    refreshToken = decryptSecret(row.encryptedToken, purposes[purpose].key);
  } catch (error) {
    if (error instanceof UnreadableSecretError) throw new NotConnectedError(purpose);
    throw error;
  }
  const key = createHash("sha256").update(refreshToken).digest("hex");
  const { accountId, email } = row;
  const forget = () => void tokens.delete(purpose);
  const known = tokens.get(purpose);
  if (known?.key === key && known.until > Date.now()) return { accountId, email, token: known.value, forget };

  const answer = await askForToken({ grant_type: "refresh_token", refresh_token: refreshToken });
  if (answer.error === "invalid_grant") {
    // Only this saved permission is broken. A newer one must not be touched.
    await getDb()
      .update(googleConnections)
      .set({ brokenAt: new Date() })
      .where(and(eq(googleConnections.purpose, purpose), eq(googleConnections.encryptedToken, row.encryptedToken)));
    throw new NotConnectedError(purpose);
  }
  if (!answer.access_token) {
    console.error("Google gave no access:", answer.error ?? "no error code");
    throw new UserError(GOOGLE_SILENT);
  }
  tokens.set(purpose, { key, value: answer.access_token, until: Date.now() + ((answer.expires_in ?? 3600) - 120) * 1000 });
  return { accountId, email, token: answer.access_token, forget };
}
