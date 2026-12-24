"use server";

import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { currentOrigin } from "@/server/auth/origin";
import { requireUser } from "@/server/auth/viewer";
import { saveForm, withMessage } from "@/server/save-form";
import { cancelUpload } from "@/server/services/files";
import { finishTeamFile, removeTeamFile, startTeamFile } from "@/server/services/team-files";
import { tidyUp } from "@/server/services/tidy";

export async function startFile(kind: string, file: { name: string; type: string; size: number }): Promise<{ fileId: string; uploadUrl: string } | { error: string }> {
  const viewer = await requireUser();
  after(() => tidyUp().catch(() => console.error("Tidying up did not finish.")));
  return withMessage(async () => startTeamFile({ ...file, kind }, viewer, await currentOrigin()));
}

export async function finishFile(fileId: string): Promise<FormState> {
  const viewer = await requireUser();
  return saveForm(z.uuid(), fileId, (id) => finishTeamFile(id, viewer));
}

export async function cancelFile(fileId: string): Promise<FormState> {
  const viewer = await requireUser();
  return withMessage(async () => {
    await cancelUpload(z.uuid().parse(fileId), viewer.userId);
    return {};
  });
}

export async function removeFile(fileId: string): Promise<FormState> {
  const viewer = await requireUser();
  return saveForm(z.uuid(), fileId, (id) => removeTeamFile(id, viewer));
}
