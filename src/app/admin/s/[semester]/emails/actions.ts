"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { emailTextSchema } from "@/lib/company-email-schema";
import { requireSemester } from "@/server/auth/viewer";
import { saveForm, withMessage } from "@/server/save-form";
import { saveEmailText } from "@/server/services/company-email";
import { markEmailed } from "@/server/services/steps";
import { revalidatePath } from "next/cache";

export async function saveText(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(emailTextSchema, Object.fromEntries(form), (text) => saveEmailText(semester.id, text, viewer.userId));
}

/** One email went to the company for all these groups. */
export async function markGroups(semesterId: string, teamIds: string[]): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(z.array(z.uuid()).min(1).max(200), teamIds, (ids) => markEmailed(semester.id, ids, viewer.userId));
}

export async function resetText(semesterId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const result = await withMessage(async (): Promise<FormState> => {
    await saveEmailText(semester.id, null, viewer.userId);
    return { saved: "The first text is back." };
  });
  revalidatePath("/", "layout");
  return result;
}
