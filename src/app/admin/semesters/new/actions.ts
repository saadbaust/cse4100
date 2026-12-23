"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { createSemester, semesterSchema } from "@/server/services/semesters";

export async function create(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  let id = "";
  const state = await saveForm(semesterSchema, Object.fromEntries(form), async (values) => {
    id = await createSemester(values, viewer.userId);
  });
  if (state.error) return state;
  redirect(`/admin/s/${id}/students`);
}
