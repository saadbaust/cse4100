"use server";

import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { signerSchema } from "@/lib/forms";
import { currentOrigin } from "@/server/auth/origin";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { saveHead } from "@/server/services/forms";
import { googleValuesSchema } from "@/server/services/google-login";
import { saveImage } from "@/server/services/images";
import { appDetailsSchema, updateAppDetails } from "@/server/services/settings";
import { replaceGoogleValues } from "@/server/services/setup";

const imageSchema = z.object({
  kind: z.enum(["logo", "banner"]),
  picture: z.file("Please choose a picture.").min(1, "Please choose a picture.").max(4_000_000, "The picture must be smaller than 4 MB."),
});

export async function saveDetails(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(appDetailsSchema, Object.fromEntries(form), (values) => updateAppDetails(values, viewer.userId));
}

export async function saveHeadInfo(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(signerSchema, Object.fromEntries(form), (head) => saveHead(head, viewer.userId));
}

export async function savePicture(kind: "logo" | "banner", _state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  return saveForm(imageSchema, { kind, picture: form.get("picture") }, async (values) =>
    saveImage(values.kind, Buffer.from(await values.picture.arrayBuffer()), viewer.userId),
  );
}

export async function saveGoogle(_state: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireSuperAdmin();
  const origin = await currentOrigin();
  return saveForm(googleValuesSchema, Object.fromEntries(form), (values) => replaceGoogleValues(values, origin, viewer.userId));
}
