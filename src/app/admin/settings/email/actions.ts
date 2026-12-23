"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { openGoogle } from "@/server/auth/connect";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { withMessage } from "@/server/save-form";
import { sendTestEmail } from "@/server/services/emails";
import { takeAttempt } from "@/server/services/rate-limits";

export async function connect(): Promise<FormState> {
  await requireSuperAdmin();
  return openGoogle("email");
}

export async function sendTest(): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  if (!(await takeAttempt(`test-email:${viewer.userId}`, { limit: 10, minutes: 60 }))) return { error: "Too many tests. Please wait an hour." };
  const result = await withMessage(async (): Promise<FormState> => {
    await sendTestEmail(viewer.email);
    return { saved: `The email was sent to ${viewer.email}. Open your inbox and check that it arrived.` };
  });
  revalidatePath("/", "layout");
  return result;
}
