"use server";

import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { registrationSchema } from "@/lib/registration";
import { clientAddress, currentOrigin } from "@/server/auth/origin";
import { requireUser } from "@/server/auth/viewer";
import { saveForm, withMessage } from "@/server/save-form";
import { cancelUpload, finishUpload } from "@/server/services/files";
import { enterCourseCode, fillChosenCompany, registerTeam, startIdCardUpload } from "@/server/services/registration";
import { tidyUp } from "@/server/services/tidy";

const codeSchema = z.object({ code: z.string().max(100, "This code is too long.") });

export async function enterCode(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireUser();
  return saveForm(codeSchema, Object.fromEntries(form), ({ code }) => enterCourseCode(code, viewer.userId));
}

export async function startIdCard(input: unknown): Promise<{ fileId: string; uploadUrl: string } | { error: string }> {
  const viewer = await requireUser();
  after(() => tidyUp().catch(() => console.error("Tidying up did not finish.")));
  return withMessage(async () => startIdCardUpload(input, viewer, await currentOrigin()));
}

export async function finishIdCard(fileId: string): Promise<FormState> {
  const viewer = await requireUser();
  return withMessage(async () => {
    await finishUpload("id-card", z.uuid().parse(fileId), viewer.userId);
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
  return withMessage(async () =>
    saveForm(registrationSchema, await fillChosenCompany(input, viewer.userId), async (values) => registerTeam(values, viewer, await clientAddress())),
  );
}
