"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { type FormKind, formKindSchema } from "@/lib/forms";
import { requireAdmin, requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { saveFormFile, saveLetterTeacher } from "@/server/services/forms";

const upload = z.object({
  kind: formKindSchema,
  file: z.file("Choose a file.").min(1, "Choose a file.").max(4_000_000, "The file must be smaller than 4 MB."),
});

export async function saveFile(semesterId: string, kind: FormKind, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(upload, { kind, file: form.get("file") }, async ({ kind: known, file }) =>
    saveFormFile(semester.id, known, { name: file.name, data: Buffer.from(await file.arrayBuffer()) }, viewer.userId),
  );
}

/** An empty choice means "the first assigned teacher". */
export async function saveTeacher(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  const person = form.get("person");
  // A name that was typed before the list existed stays until someone else is chosen.
  if (person === "typed") return { saved: "Saved." };
  return saveForm(z.uuid("Choose a person from the list.").nullable(), person || null, (value) => saveLetterTeacher(semester.id, value, viewer.userId));
}
