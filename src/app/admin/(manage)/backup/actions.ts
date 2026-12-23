"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/server/auth/viewer";
import { withMessage } from "@/server/save-form";
import { backUpSemester } from "@/server/services/backup";

export async function backUp(semesterId: string): Promise<FormState> {
  const viewer = await requireAdmin();
  const result = await withMessage(async (): Promise<FormState> => {
    const name = await backUpSemester(z.uuid().parse(semesterId), viewer.userId);
    return { saved: `Saved in Google Drive as “${name}”.` };
  });
  revalidatePath("/admin/backup");
  return result;
}
