"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff, VIEW_COOKIE } from "@/server/auth/viewer";

/** The cookie can only take rights away, and it is ignored for everyone who is not a super admin. */
export async function changeView(form: FormData): Promise<void> {
  await requireStaff();
  const view = z.enum(["admin", "teacher"]).safeParse(form.get("view"));
  const store = await cookies();
  if (view.success) store.set(VIEW_COOKIE, view.data, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  else store.delete(VIEW_COOKIE);
  redirect("/admin");
}
