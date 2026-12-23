"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireAdmin, requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import {
  addImportantDate,
  archiveSemester,
  importantDateSchema,
  removeImportantDate,
  resumeRegistration,
  semesterSchema,
  updateSemester,
} from "@/server/services/semesters";
import { setTeacher } from "@/server/services/staff";

const id = z.uuid();

export async function saveSemester(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(semesterSchema, Object.fromEntries(form), (values) =>
    updateSemester(semester.id, values, viewer.userId),
  );
}

export async function addDate(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(importantDateSchema, Object.fromEntries(form), (values) =>
    addImportantDate(semester.id, values, viewer.userId),
  );
}

export async function removeDate(semesterId: string, dateId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(id, dateId, (value) => removeImportantDate(semester.id, value, viewer.userId));
}

export async function resume(semesterId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(id, semester.id, () => resumeRegistration(semester.id, viewer.userId));
}

export async function archive(semesterId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(id, semester.id, () => archiveSemester(semester.id, viewer.userId));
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
