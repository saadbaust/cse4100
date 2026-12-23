"use server";

import { redirect } from "next/navigation";
import { clientAddress, currentOrigin } from "@/server/auth/origin";
import { deleteSetupCookie, readSetupCookie, writeSetupCookie } from "@/server/auth/setup-cookie";
import { getViewer, requireSuperAdmin } from "@/server/auth/viewer";
import { googleValuesSchema } from "@/server/services/google-login";
import { takeAttempt } from "@/server/services/rate-limits";
import { createSetupRecoveryCode, finishSetup, resumeSetup, saveSetupCredentials } from "@/server/services/setup";

export type FormState = { error?: string };

const TOO_MANY = "Too many tries. Please wait 30 minutes and try again.";

async function tooManyTries() {
  return !(await takeAttempt(`setup:${await clientAddress()}`, { limit: 20, minutes: 30 }));
}

export async function saveGoogleValues(_state: FormState, form: FormData): Promise<FormState> {
  if (await tooManyTries()) return { error: TOO_MANY };
  const values = googleValuesSchema.safeParse(Object.fromEntries(form));
  if (!values.success) return { error: values.error.issues[0]?.message };

  const editor = {
    origin: await currentOrigin(),
    setupToken: await readSetupCookie(),
    viewer: await getViewer(),
  };
  const result = await saveSetupCredentials(values.data, editor);
  if (!result.ok) return { error: result.message };
  if (result.setupToken) await writeSetupCookie(result.setupToken);
  redirect("/setup");
}

export async function resumeOnThisDevice(_state: FormState, form: FormData): Promise<FormState> {
  if (await tooManyTries()) return { error: TOO_MANY };
  const secret = form.get("clientSecret");
  const token = typeof secret === "string" ? await resumeSetup(secret) : null;
  if (!token) return { error: "This is not the Client Secret that was saved. Copy it again from Google." };
  await writeSetupCookie(token);
  redirect("/setup");
}

export async function showRecoveryCode(): Promise<{ code: string | null }> {
  const viewer = await requireSuperAdmin();
  return { code: await createSetupRecoveryCode(viewer.userId) };
}

export async function finish(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  if (form.get("saved") !== "on") return { error: "First save the recovery code, then tick the box." };
  if (!(await finishSetup(viewer.userId))) return { error: "First press “Show my recovery code”." };
  await deleteSetupCookie();
  redirect("/admin");
}
