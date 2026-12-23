"use server";

import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { registrationSchema } from "@/lib/registration";
import { clientAddress, currentOrigin } from "@/server/auth/origin";
import { requireUser } from "@/server/auth/viewer";
import { saveForm, withMessage } from "@/server/save-form";
import { alertPaused } from "@/server/services/emails";
import { cancelUpload, finishUpload } from "@/server/services/files";
import { enterCourseCode, registerTeam, startIdCardUpload } from "@/server/services/registration";

const codeSchema = z.object({ code: z.string().max(100, "This code is too long.") });

export async function enterCode(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireUser();
  return saveForm(codeSchema, Object.fromEntries(form), ({ code }) => enterCourseCode(code, viewer.userId));
}

export async function startIdCard(input: unknown): Promise<{ fileId: string; uploadUrl: string } | { error: string }> {
  const viewer = await requireUser();
  return withMessage(async () => startIdCardUpload(input, viewer, await currentOrigin()));
}

export async function finishIdCard(fileId: string): Promise<FormState> {
  const viewer = await requireUser();
  return withMessage(async () => {
    await finishUpload(z.uuid().parse(fileId), viewer.userId);
    return {};
  });
}

export async function cancelIdCard(fileId: string): Promise<FormState> {
  const viewer = await requireUser();
  return withMessage(async () => {
    await cancelUpload(z.uuid().parse(fileId), viewer.userId);
    return {};
  });
}

export async function register(input: unknown): Promise<FormState> {
  const viewer = await requireUser();
  const [origin, address] = await Promise.all([currentOrigin(), clientAddress()]);
  const result = await saveForm(registrationSchema, input, (values) => registerTeam(values, viewer, address));
  // This registration may be the one that paused registration.
  if (result.error) after(() => alertPaused(origin));
  return result;
}
