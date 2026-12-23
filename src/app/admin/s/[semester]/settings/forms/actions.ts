"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { type FormKind, formKindSchema, padMarginSchema, signerSchema } from "@/lib/forms";
import { requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { saveFormFile, saveLetterTeacher, savePadMargin } from "@/server/services/forms";

const upload = z.object({
  kind: formKindSchema,
  file: z.file("Choose a file.").min(1, "Choose a file.").max(4_000_000, "The file must be smaller than 4 MB."),
});

export async function saveFile(semesterId: string, kind: FormKind, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(upload, { kind, file: form.get("file") }, async ({ kind: known, file }) =>
    saveFormFile(semester.id, known, { name: file.name, data: Buffer.from(await file.arrayBuffer()) }, viewer.userId),
  );
}

export async function saveMargin(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(padMarginSchema, Object.fromEntries(form), ({ margin }) => savePadMargin(semester.id, margin, viewer.userId));
}

export async function saveTeacher(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(signerSchema, Object.fromEntries(form), (teacher) => saveLetterTeacher(semester.id, teacher, viewer.userId));
}
