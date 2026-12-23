"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formatSize } from "@/lib/files";
import type { FormState } from "@/lib/form-state";
import { createConnectState } from "@/server/auth/connect-cookie";
import { currentOrigin } from "@/server/auth/origin";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { createEmptyFile, deleteFile, newDriveId } from "@/server/google/drive";
import { saveForm } from "@/server/save-form";
import { ensureSemesterFolders } from "@/server/services/drive-folders";
import { UserError } from "@/server/services/errors";
import { cancelUpload, deleteTestFile, finishUpload, startUpload, uploadSchema } from "@/server/services/files";
import { connectAddress, getDriveAccess, readAbout } from "@/server/services/google-connections";
import { CONNECT_CALLBACK, getGoogleCredentials, testGoogleValues } from "@/server/services/google-login";
import { listSemesters } from "@/server/services/semesters";

async function withMessage<Result>(work: () => Promise<Result>): Promise<Result | { error: string }> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

export async function connect(): Promise<FormState> {
  await requireSuperAdmin();
  const [origin, google] = await Promise.all([currentOrigin(), getGoogleCredentials()]);
  if (google.state !== "ready") return { error: "Save the Google login values first." };
  // Google would show its own error page. This explains the problem here instead.
  const problem = await testGoogleValues(google, origin, CONNECT_CALLBACK);
  if (problem) return { error: problem };
  redirect(await connectAddress(origin, await createConnectState()));
}

export async function testConnection(): Promise<FormState> {
  await requireSuperAdmin();
  const result = await withMessage(async (): Promise<FormState> => {
    const { storageQuota } = await readAbout((await getDriveAccess()).token);
    const id = await newDriveId();
    await createEmptyFile(id, "Connection test (can be deleted)");
    await deleteFile(id);
    const free = storageQuota?.limit ? Number(storageQuota.limit) - Number(storageQuota.usage ?? 0) : null;
    return {
      saved: `Google Drive works. A test file was created and deleted.${free === null ? "" : ` Free space: ${formatSize(Math.max(0, free))}.`}`,
    };
  });
  revalidatePath("/", "layout");
  return result;
}

export async function startTestUpload(input: unknown): Promise<{ fileId: string; uploadUrl: string } | { error: string }> {
  const viewer = await requireSuperAdmin();
  const upload = uploadSchema.safeParse(input);
  if (!upload.success) return { error: upload.error.issues[0]?.message ?? "This file can't be used." };
  return withMessage(async () => {
    const semester = (await listSemesters(viewer)).find((row) => !row.archivedAt);
    if (!semester) throw new UserError("Create a semester first. The test file goes into its folder.");
    const { pending } = await ensureSemesterFolders(semester);
    return startUpload(upload.data, {
      kind: "test",
      semesterId: semester.id,
      folderId: pending,
      userId: viewer.userId,
      origin: await currentOrigin(),
    });
  });
}

export async function finishTestUpload(fileId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(z.uuid(), fileId, (id) => finishUpload(id, viewer.userId));
}

export async function cancelTestUpload(fileId: string): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(z.uuid(), fileId, (id) => cancelUpload(id, viewer.userId));
}

export async function removeTestFile(fileId: string): Promise<FormState> {
  await requireSuperAdmin();
  return saveForm(z.uuid(), fileId, deleteTestFile);
}
