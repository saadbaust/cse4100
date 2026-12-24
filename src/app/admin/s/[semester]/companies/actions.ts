"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { companyInfoSchema } from "@/lib/registration";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import {
  addFullCompany,
  companyKey,
  deleteCompany,
  editCompany,
  fullNameSchema,
  mergeCompanies,
  mergeSchema,
  setFull,
  setMain,
} from "@/server/services/semester-companies";
import { tryToFile } from "@/server/services/teams";

/** The folders in Drive get the new name afterwards, one after the other. */
const renameFolders = (teams: string[]) =>
  after(async () => {
    for (const team of teams) await tryToFile(team);
  });

const choice = z.object({ key: companyKey, on: z.boolean() });

export async function makeMain(semesterId: string, key: string, on: boolean): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(choice, { key, on }, async (values) => renameFolders(await setMain(semester.id, values.key, values.on, viewer.userId)));
}

export async function makeFull(semesterId: string, key: string, on: boolean): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(choice, { key, on }, (values) => setFull(semester.id, values.key, values.on, viewer.userId));
}

export async function addFull(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(fullNameSchema, Object.fromEntries(form), ({ name }) => addFullCompany(semester.id, name, viewer.userId));
}

export async function merge(semesterId: string, input: unknown): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(mergeSchema, input, async (values) => renameFolders(await mergeCompanies(semester.id, values, viewer.userId)));
}

export async function remove(semesterId: string, key: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(companyKey, key, (value) => deleteCompany(semester.id, value, viewer.userId));
}

export async function save(semesterId: string, key: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const state = await saveForm(companyInfoSchema, Object.fromEntries(form), async (info) =>
    renameFolders(await editCompany(semester.id, companyKey.parse(key), info, viewer.userId)),
  );
  if (state.error) return state;
  redirect(`${semesterPath(semester)}/companies`);
}
