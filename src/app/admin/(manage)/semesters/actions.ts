"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { createSemester, deleteSemester, semesterSchema, setLocked } from "@/server/services/semesters";

const id = z.uuid();

export async function create(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  return saveForm(semesterSchema, Object.fromEntries(form), (values) => createSemester(values, viewer.userId));
}

export async function lock(semesterId: string, locked: boolean): Promise<FormState> {
  const viewer = await requireAdmin();
  return saveForm(z.object({ semesterId: id, locked: z.boolean() }), { semesterId, locked }, (values) =>
    setLocked(values.semesterId, values.locked, viewer.userId),
  );
}

export async function remove(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const state = await saveForm(z.object({ semesterId: id, name: z.string().max(200) }), { semesterId, name: form.get("name") }, (values) =>
    deleteSemester(values.semesterId, values.name, viewer.userId),
  );
  if (state.error) return state;
  redirect("/admin/semesters");
}
