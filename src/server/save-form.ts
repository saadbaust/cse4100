import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { UserError } from "@/server/services/errors";

/** Checks the input, saves it and turns problems the person can fix into a message. */
export async function saveForm<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  save: (values: z.output<Schema>) => Promise<unknown>,
): Promise<FormState> {
  const values = schema.safeParse(input);
  if (!values.success) return { error: values.error.issues[0]?.message };
  try {
    await save(values.data);
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  revalidatePath("/", "layout");
  return { saved: "Saved." };
}

/** For actions that return something other than "Saved." */
export async function withMessage<Result>(work: () => Promise<Result>): Promise<Result | { error: string }> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}
