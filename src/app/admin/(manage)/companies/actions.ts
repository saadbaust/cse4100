"use server";

import { after } from "next/server";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { mergeCompanies, mergeSchema } from "@/server/services/companies";
import { tryToFile } from "@/server/services/teams";

export async function merge(input: unknown): Promise<FormState> {
  const viewer = await requireAdmin();
  return saveForm(mergeSchema, input, async (values) => {
    const teams = await mergeCompanies(values, viewer.userId);
    // The folders in Drive get the new name afterwards, one after the other.
    after(async () => {
      for (const team of teams) await tryToFile(team);
    });
  });
}
