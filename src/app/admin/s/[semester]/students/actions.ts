"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { type RawTable, studentSchema } from "@/lib/student-list";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { readSpreadsheet } from "@/server/services/spreadsheet";
import {
  addStudent,
  compareStudents,
  type ListComparison,
  removeStudent,
  saveStudentList,
  studentListSchema,
  updateStudent,
} from "@/server/services/students";
import { moveStudent } from "@/server/services/teams";

export async function add(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(studentSchema, Object.fromEntries(form), (student) => addStudent(semester.id, student, viewer.userId));
}

export async function update(semesterId: string, id: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const state = await saveForm(studentSchema, Object.fromEntries(form), (student) =>
    updateStudent(semester.id, z.uuid().parse(id), student, viewer.userId),
  );
  if (state.error) return state;
  redirect(`${semesterPath(semester)}/students`);
}

export async function remove(semesterId: string, id: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const state = await saveForm(z.uuid(), id, (value) => removeStudent(semester.id, value, viewer.userId));
  if (state.error) return state;
  redirect(`${semesterPath(semester)}/students`);
}

export async function readFile(semesterId: string, form: FormData): Promise<{ table: RawTable } | { error: string }> {
  await requireSemester(semesterId);
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Please choose a file." };
  const result = await readSpreadsheet(file.name, Buffer.from(await file.arrayBuffer()));
  return result.ok ? { table: result.table } : { error: result.message };
}

export async function compare(semesterId: string, list: unknown): Promise<ListComparison | { error: string }> {
  const { semester } = await requireSemester(semesterId);
  const students = studentListSchema.safeParse(list);
  if (!students.success) return { error: students.error.issues[0]?.message ?? "The list can't be used." };
  return compareStudents(semester.id, students.data);
}

export async function saveList(semesterId: string, list: unknown): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(studentListSchema, list, (students) => saveStudentList(semester.id, students, viewer.userId));
}

/** An empty choice means "no group", and "new" makes a group. */
export async function move(semesterId: string, studentId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const input = { studentId, teamId: form.get("team") || null };
  return saveForm(z.object({ studentId: z.uuid(), teamId: z.union([z.uuid(), z.literal("new")]).nullable() }), input, (values) =>
    moveStudent(semester.id, values.studentId, values.teamId, viewer),
  );
}
