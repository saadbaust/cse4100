"use server";

import type { FormState } from "@/lib/form-state";
import { requireStaff } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { contactSchema, updateOwnContact } from "@/server/services/staff";

export async function saveContact(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireStaff();
  const input = { ...Object.fromEntries(form), showPhone: form.get("showPhone") === "on" };
  return saveForm(contactSchema, input, (values) => updateOwnContact(viewer.userId, values));
}
