"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { settingsPath } from "@/lib/semester-address";
import { requireAdmin, requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { addFullCompany, fullCompanySchema, removeFullCompany } from "@/server/services/full-companies";
import {
  addImportantDate,
  importantDateSchema,
  removeImportantDate,
  resumeRegistration,
  semesterSchema,
  updateSemester,
} from "@/server/services/semesters";
import { setTeacher } from "@/server/services/staff";

const id = z.uuid();

export async function saveSemester(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  let path = "";
  const state = await saveForm(semesterSchema, Object.fromEntries(form), async (values) => {
    await updateSemester(semester.id, values, viewer.userId);
    path = settingsPath({ id: semester.id, name: values.name });
  });
  // Another name has another address. The page that is open would not be found any more.
  if (!state.error && path !== settingsPath(semester)) redirect(path);
  return state;
}

export async function addDate(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(importantDateSchema, Object.fromEntries(form), (values) =>
    addImportantDate(semester.id, values, viewer.userId),
  );
}

export async function removeDate(semesterId: string, dateId: string): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(id, dateId, (value) => removeImportantDate(semester.id, value, viewer.userId));
}

export async function markFull(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(fullCompanySchema, Object.fromEntries(form), ({ name }) => addFullCompany(semester.id, name, viewer.userId));
}

export async function openAgain(semesterId: string, companyId: string): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(id, companyId, (value) => removeFullCompany(semester.id, value, viewer.userId));
}

export async function resume(semesterId: string): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(id, semester.id, () => resumeRegistration(semester.id, viewer.userId));
}

/** Only admins decide who teaches a semester. */
export async function assignTeacher(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(id, form.get("person"), (person) => setTeacher(semester.id, person, true, viewer.userId));
}

export async function unassignTeacher(semesterId: string, personId: string): Promise<FormState> {
  const viewer = await requireAdmin();
  const { semester } = await requireSemester(semesterId);
  return saveForm(id, personId, (person) => setTeacher(semester.id, person, false, viewer.userId));
}
