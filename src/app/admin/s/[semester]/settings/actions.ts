"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireSuperAdmin } from "@/server/auth/viewer";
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

const id = z.uuid();
const twoIds = z.object({ semesterId: id, dateId: id });

export async function saveSemester(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(semesterSchema, Object.fromEntries(form), (values) =>
    updateSemester(id.parse(semesterId), values, viewer.userId),
  );
}

export async function addDate(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(importantDateSchema, Object.fromEntries(form), (values) =>
    addImportantDate(id.parse(semesterId), values, viewer.userId),
  );
}

export async function removeDate(semesterId: string, dateId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(twoIds, { semesterId, dateId }, (ids) => removeImportantDate(ids.semesterId, ids.dateId, viewer.userId));
}

export async function resume(semesterId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(id, semesterId, (value) => resumeRegistration(value, viewer.userId));
}

export async function archive(semesterId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(id, semesterId, (value) => archiveSemester(value, viewer.userId));
}
