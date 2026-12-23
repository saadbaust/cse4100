"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { type FormKind, formKindSchema, padMarginSchema } from "@/lib/forms";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { saveFormFile, savePadMargin } from "@/server/services/forms";

const upload = z.object({
  semesterId: z.uuid(),
  kind: formKindSchema,
  file: z.file("Choose a file.").min(1, "Choose a file.").max(4_000_000, "The file must be smaller than 4 MB."),
});

export async function saveFile(semesterId: string, kind: FormKind, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(upload, { semesterId, kind, file: form.get("file") }, async ({ file, ...target }) =>
    saveFormFile(target.semesterId, target.kind, { name: file.name, data: Buffer.from(await file.arrayBuffer()) }, viewer.userId),
  );
}

export async function saveMargin(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(padMarginSchema, Object.fromEntries(form), ({ margin }) => savePadMargin(z.uuid().parse(semesterId), margin, viewer.userId));
}
