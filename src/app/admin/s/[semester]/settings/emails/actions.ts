"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { EMAIL_KINDS, type EmailKind, templateSchema } from "@/lib/templates";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { saveTemplate } from "@/server/services/emails";

const target = z.object({ semesterId: z.uuid(), kind: z.enum(EMAIL_KINDS) });

export async function saveText(semesterId: string, kind: EmailKind, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  const known = target.parse({ semesterId, kind });
  return saveForm(templateSchema(known.kind), Object.fromEntries(form), (text) => saveTemplate(known.semesterId, known.kind, text, viewer.userId));
}

export async function resetText(semesterId: string, kind: EmailKind): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(target, { semesterId, kind }, (known) => saveTemplate(known.semesterId, known.kind, null, viewer.userId));
}
