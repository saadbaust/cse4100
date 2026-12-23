"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { addPerson, newPersonSchema, personSchema, removePerson, updatePerson } from "@/server/services/staff";

const read = (form: FormData) => ({
  name: form.get("name"),
  email: form.get("email"),
  isSuperAdmin: form.get("role") === "super-admin",
  semesterIds: form.getAll("semesterIds"),
});

export async function add(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(newPersonSchema, read(form), (values) => addPerson(values, viewer.userId));
}

export async function update(userId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  const state = await saveForm(personSchema, read(form), (values) =>
    updatePerson(z.uuid().parse(userId), values, viewer.userId),
  );
  if (state.error) return state;
  redirect(userId === viewer.userId ? "/continue" : "/admin/people");
}

export async function remove(userId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  const state = await saveForm(z.uuid(), userId, (id) => removePerson(id, viewer.userId));
  if (state.error) return state;
  redirect(userId === viewer.userId ? "/continue" : "/admin/people");
}
