"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { currentOrigin } from "@/server/auth/origin";
import { requireAdmin, requireSuperAdmin } from "@/server/auth/viewer";
import { withMessage } from "@/server/save-form";
import { backUpSemester } from "@/server/services/backup";
import { finishFileRestore, listExpectedFiles, restoreDatabase, startFileRestore } from "@/server/services/restore";

export async function backUp(semesterId: string): Promise<FormState> {
  const viewer = await requireAdmin();
  const result = await withMessage(async (): Promise<FormState> => {
    const name = await backUpSemester(z.uuid().parse(semesterId), viewer.userId);
    return { saved: `Saved in Google Drive as “${name}”.` };
  });
  revalidatePath("/admin/backup");
  return result;
}

/** The browser takes the data out of the zip and packs it, because Vercel refuses requests above 4.5 MB. */
export async function restore(form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  const file = form.get("copy");
  if (!(file instanceof File)) return { error: "Choose the zip file first." };
  // The page is not refreshed: after a move, this browser is signed in as a person who does not exist any more, and would lose the message.
  return withMessage(async (): Promise<FormState> => {
    await restoreDatabase(new Uint8Array(await file.arrayBuffer()), viewer, form.get("replaces") === "yes");
    return { saved: "Restored." };
  });
}

export async function expectedFiles() {
  await requireSuperAdmin();
  return listExpectedFiles();
}

const driveId = z.string().regex(/^[\w-]{10,200}$/);

export async function startFile(id: string) {
  await requireSuperAdmin();
  return withMessage(async () => startFileRestore(z.uuid().parse(id), await currentOrigin()));
}

export async function finishFile(id: string, newId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return withMessage(async (): Promise<FormState> => {
    await finishFileRestore(z.uuid().parse(id), driveId.parse(newId), viewer.userId);
    return {};
  });
}
