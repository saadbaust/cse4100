"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireAdmin, requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { saveLetterTeacher } from "@/server/services/forms";

/** An empty choice means "the first assigned teacher". */
export async function saveTeacher(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  const person = form.get("person");
  // A name that was typed before the list existed stays until someone else is chosen.
  if (person === "typed") return { saved: "Saved." };
  return saveForm(z.uuid("Choose a person from the list.").nullable(), person || null, (value) => saveLetterTeacher(semester.id, value, viewer.userId));
}
