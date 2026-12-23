import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { createRecoveryCode, hashRecoveryCode } from "@/server/crypto/recovery-code";
import { getDb, type Transaction } from "@/server/db";
import { appSettings, staff } from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import {
  type GoogleValues,
  getGoogleCredentials,
  readGoogleCredentials,
  testGoogleValues,
  writeGoogleCredentials,
} from "./google-login";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function sameText(a: string, b: string) {
  return timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
}

/** Locks the settings row, so that setup steps and first sign-ins happen one at a time. */
export async function lockSettings(tx: Transaction) {
  await tx.insert(appSettings).values({}).onConflictDoNothing();
  const [row] = await tx.select().from(appSettings).for("update");
  return row!;
}

export async function hasSuperAdmin(tx: Transaction) {
  const rows = await tx.select({ id: staff.userId }).from(staff).where(eq(staff.isSuperAdmin, true)).limit(1);
  return rows.length > 0;
}

export function setupTokenMatches(settings: { setupTokenHash: string | null }, token: string | undefined) {
  return !!token && !!settings.setupTokenHash && sameText(settings.setupTokenHash, hash(token));
}

/** A random secret, created once and kept in the database. */
export const getSessionSecret = cache(async (): Promise<string> => {
  const [row] = await getDb().select({ secret: appSettings.sessionSecret }).from(appSettings);
  if (row?.secret) return row.secret;
  return getDb().transaction(async (tx) => {
    const settings = await lockSettings(tx);
    if (settings.sessionSecret) return settings.sessionSecret;
    const secret = randomBytes(32).toString("base64url");
    await tx.update(appSettings).set({ sessionSecret: secret });
    return secret;
  });
});

export type SetupState = {
  google: "missing" | "unreadable" | "ready";
  hasSuperAdmin: boolean;
  hasRecoveryCode: boolean;
  completed: boolean;
};

export const getSetupState = cache(async (): Promise<SetupState> => {
  const db = getDb();
  const [[settings], admins, google] = await Promise.all([
    db.select().from(appSettings),
    db.select({ id: staff.userId }).from(staff).where(eq(staff.isSuperAdmin, true)).limit(1),
    getGoogleCredentials(),
  ]);
  return {
    google: google.state,
    hasSuperAdmin: admins.length > 0,
    hasRecoveryCode: !!settings?.recoveryCodeHash,
    completed: !!settings?.setupCompletedAt,
  };
});

export async function isSetupBrowser(token: string | undefined): Promise<boolean> {
  const [settings] = await getDb().select().from(appSettings);
  return !!settings && setupTokenMatches(settings, token);
}

type Editor = { origin: string; setupToken: string | undefined; viewer: { userId: string; isSuperAdmin: boolean } | null };
type SaveResult = { ok: true; setupToken: string | null } | { ok: false; message: string };

const FINISHED = { ok: false, message: "Setup is already finished." } as const;
const NOT_ALLOWED = "Setup was started on another device. Reload this page to continue.";

export async function saveSetupCredentials(values: GoogleValues, editor: Editor): Promise<SaveResult> {
  // After the setup, strangers can't use this to send requests to Google.
  if ((await getSetupState()).completed) return FINISHED;
  const problem = await testGoogleValues(values, editor.origin);
  if (problem) return { ok: false, message: problem };

  return getDb().transaction(async (tx): Promise<SaveResult> => {
    const settings = await lockSettings(tx);
    if (settings.setupCompletedAt) return FINISHED;

    if (await hasSuperAdmin(tx)) {
      if (!editor.viewer?.isSuperAdmin) return { ok: false, message: NOT_ALLOWED };
      await writeGoogleCredentials(tx, values);
      await logActivity(tx, "Saved the Google login values", editor.viewer.userId);
      return { ok: true, setupToken: null };
    }

    const started = (await readGoogleCredentials(tx)).state === "ready";
    if (started && !setupTokenMatches(settings, editor.setupToken)) return { ok: false, message: NOT_ALLOWED };
    const token = randomBytes(32).toString("base64url");
    await writeGoogleCredentials(tx, values);
    await tx.update(appSettings).set({ setupTokenHash: hash(token) });
    await logActivity(tx, "Saved the Google login values", null);
    return { ok: true, setupToken: token };
  });
}

/** Lets the owner continue on another device. Knowing the Client Secret proves who they are. */
export async function resumeSetup(clientSecret: string): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    await lockSettings(tx);
    const google = await readGoogleCredentials(tx);
    if (google.state !== "ready" || (await hasSuperAdmin(tx))) return null;
    if (!sameText(google.clientSecret, clientSecret.trim())) return null;
    const token = randomBytes(32).toString("base64url");
    await tx.update(appSettings).set({ setupTokenHash: hash(token) });
    return token;
  });
}

/** Can be repeated until setup is finished. Each new code replaces the last one. */
export async function createSetupRecoveryCode(userId: string): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    if ((await lockSettings(tx)).setupCompletedAt) return null;
    const code = createRecoveryCode();
    await tx.update(appSettings).set({ recoveryCodeHash: hashRecoveryCode(code) });
    await logActivity(tx, "Created a recovery code", userId);
    return code;
  });
}

export async function finishSetup(userId: string): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const settings = await lockSettings(tx);
    if (settings.setupCompletedAt) return true;
    if (!settings.recoveryCodeHash || !(await hasSuperAdmin(tx))) return false;
    await tx.update(appSettings).set({ setupCompletedAt: new Date(), setupTokenHash: null });
    await logActivity(tx, "Finished setup", userId);
    return true;
  });
}

type RecoveryResult = { ok: true; recoveryCode: string } | { ok: false; message: string };

/** Saves new Google values after a database password change. The used code is replaced. */
export async function recoverGoogleLogin(code: string, values: GoogleValues, origin: string): Promise<RecoveryResult> {
  const wrongCode = { ok: false, message: "This recovery code is not correct. Check every group of characters." } as const;
  const matches = (saved: string | null | undefined) => !!saved && sameText(saved, hashRecoveryCode(code));

  const [current] = await getDb().select().from(appSettings);
  if (!matches(current?.recoveryCodeHash)) return wrongCode;
  const problem = await testGoogleValues(values, origin);
  if (problem) return { ok: false, message: problem };

  return getDb().transaction(async (tx): Promise<RecoveryResult> => {
    if (!matches((await lockSettings(tx)).recoveryCodeHash)) return wrongCode;
    const recoveryCode = createRecoveryCode();
    await writeGoogleCredentials(tx, values);
    await tx.update(appSettings).set({ recoveryCodeHash: hashRecoveryCode(recoveryCode) });
    await logActivity(tx, "Used the recovery code", null);
    return { ok: true, recoveryCode };
  });
}

/** Used in Settings, after setup. Google has to accept the new values before the old ones are replaced. */
export async function replaceGoogleValues(values: GoogleValues, origin: string, userId: string) {
  const problem = await testGoogleValues(values, origin);
  if (problem) throw new UserError(problem);
  await getDb().transaction(async (tx) => {
    await lockSettings(tx);
    await writeGoogleCredentials(tx, values);
    await logActivity(tx, "Saved the Google login values", userId);
  });
}
