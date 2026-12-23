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

/** The app can see only the files it made itself. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const TOKEN_PURPOSE = "google-drive-token";

export class NotConnectedError extends UserError {
  constructor() {
    super("Google Drive is not connected. A super admin has to connect it again in App settings.");
  }
}

export const DRIVE_API_OFF =
  "The Google Drive API is turned off in your Google project. Open Google Cloud, search for “Google Drive API”, press Enable, wait a few minutes and try again.";
const GOOGLE_SILENT = "Google did not answer. Wait a minute and try again.";

async function askForToken(values: Record<string, string>) {
  const google = await readGoogleCredentials(getDb());
  if (google.state !== "ready") throw new NotConnectedError();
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
    })
    .parse(answer);
}

/** The address of Google's permission page. */
export async function connectAddress(origin: string, state: string) {
  const google = await readGoogleCredentials(getDb());
  if (google.state !== "ready") throw new UserError("Save the Google login values first.");
  const query = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: `${origin}${CONNECT_CALLBACK}`,
    response_type: "code",
    scope: DRIVE_SCOPE,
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

/** Finishes the connection after the person has agreed on Google's page. */
export async function saveDriveConnection(code: string, origin: string, userId: string) {
  const answer = await askForToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: `${origin}${CONNECT_CALLBACK}`,
  });
  if (!answer.access_token || !answer.refresh_token) {
    console.error("Google Drive was not connected:", answer.error ?? "no lasting permission");
    throw new UserError("Google did not finish the connection. Please press Connect again.");
  }
  if (!answer.scope?.split(" ").includes(DRIVE_SCOPE)) {
    throw new UserError("The permission for Google Drive was not ticked on Google's page. Press Connect again and tick it.");
  }
  const { user } = await readAbout(answer.access_token);
  const values = {
    accountId: user.permissionId,
    email: user.emailAddress,
    encryptedToken: encryptSecret(answer.refresh_token, TOKEN_PURPOSE),
    brokenAt: null,
    connectedAt: new Date(),
  };
  await getDb().transaction(async (tx) => {
    await tx
      .insert(googleConnections)
      .values({ purpose: "drive", ...values })
      .onConflictDoUpdate({ target: googleConnections.purpose, set: values });
    await logActivity(tx, "Connected Google Drive", userId, { detail: user.emailAddress });
  });
}

export type DriveConnection = { state: "missing" } | { state: "broken" | "ready"; email: string; connectedAt: Date };

export const getDriveConnection = cache(async (): Promise<DriveConnection> => {
  const [row] = await getDb().select().from(googleConnections).where(eq(googleConnections.purpose, "drive"));
  if (!row) return { state: "missing" };
  let readable = !row.brokenAt;
  try {
    decryptSecret(row.encryptedToken, TOKEN_PURPOSE);
  } catch {
    readable = false;
  }
  return { state: readable ? "ready" : "broken", email: row.email, connectedAt: row.connectedAt };
});

export async function isDriveReady() {
  return (await getDriveConnection()).state === "ready";
}

/** Access tokens last an hour. They are kept in memory only. */
const tokens = new Map<string, { value: string; until: number }>();

export type DriveAccess = { accountId: string; token: string; forget: () => void };

export async function getDriveAccess(): Promise<DriveAccess> {
  const [row] = await getDb().select().from(googleConnections).where(eq(googleConnections.purpose, "drive"));
  if (!row || row.brokenAt) throw new NotConnectedError();
  let refreshToken: string;
  try {
    refreshToken = decryptSecret(row.encryptedToken, TOKEN_PURPOSE);
  } catch (error) {
    if (error instanceof UnreadableSecretError) throw new NotConnectedError();
    throw error;
  }
  const key = createHash("sha256").update(refreshToken).digest("hex");
  const forget = () => void tokens.delete(key);
  const known = tokens.get(key);
  if (known && known.until > Date.now()) return { accountId: row.accountId, token: known.value, forget };

  const answer = await askForToken({ grant_type: "refresh_token", refresh_token: refreshToken });
  if (answer.error === "invalid_grant") {
    // Only this saved permission is broken. A newer one must not be touched.
    await getDb()
      .update(googleConnections)
      .set({ brokenAt: new Date() })
      .where(and(eq(googleConnections.purpose, "drive"), eq(googleConnections.encryptedToken, row.encryptedToken)));
    throw new NotConnectedError();
  }
  if (!answer.access_token) {
    console.error("Google gave no access to Drive:", answer.error ?? "no error code");
    throw new UserError(GOOGLE_SILENT);
  }
  tokens.clear();
  tokens.set(key, { value: answer.access_token, until: Date.now() + ((answer.expires_in ?? 3600) - 120) * 1000 });
  return { accountId: row.accountId, token: answer.access_token, forget };
}
