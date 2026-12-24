"use server";

import type { FormState } from "@/lib/form-state";
import { memberChangeSchema, placementSchema } from "@/lib/registration";
import { requireUser } from "@/server/auth/viewer";
import { saveForm, withMessage } from "@/server/save-form";
import { askForCompany, askForMembers } from "@/server/services/change-requests";
import { fillChosenCompany } from "@/server/services/registration";

export async function sendMembers(input: unknown): Promise<FormState> {
  const viewer = await requireUser();
  return saveForm(memberChangeSchema, input, (change) => askForMembers(change, viewer.userId));
}

export async function sendCompany(input: unknown): Promise<FormState> {
  const viewer = await requireUser();
  return withMessage(async () => saveForm(placementSchema, await fillChosenCompany(input, viewer.userId), (placement) => askForCompany(placement, viewer.userId)));
}
