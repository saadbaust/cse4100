"use server";

import { z } from "zod";
import { clientAddress, currentOrigin } from "@/server/auth/origin";
import { googleValuesSchema } from "@/server/services/google-login";
import { takeAttempt } from "@/server/services/rate-limits";
import { recoverGoogleLogin } from "@/server/services/setup";

const recoverySchema = googleValuesSchema.extend({
  recoveryCode: z.string().min(1, "Enter your recovery code.").max(100, "This recovery code is too long."),
});

export type RecoveryState = { error?: string; newCode?: string };

export async function recover(_state: RecoveryState, form: FormData): Promise<RecoveryState> {
  if (!(await takeAttempt(`recover:${await clientAddress()}`, { limit: 5, minutes: 30 }))) {
    return { error: "Too many tries. Please wait 30 minutes and try again." };
  }
  const values = recoverySchema.safeParse(Object.fromEntries(form));
  if (!values.success) return { error: values.error.issues[0]?.message };
  const { recoveryCode, ...google } = values.data;
  const result = await recoverGoogleLogin(recoveryCode, google, await currentOrigin());
  return result.ok ? { newCode: result.recoveryCode } : { error: result.message };
}
