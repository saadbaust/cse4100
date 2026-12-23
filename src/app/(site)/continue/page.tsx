import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/viewer";
import { getSetupState } from "@/server/services/setup";

/** Everyone lands here after signing in and is sent to their own part of the app. */
export default async function ContinuePage() {
  const viewer = await requireUser();
  if (!viewer.isStaff) redirect("/register");
  const { completed } = await getSetupState();
  redirect(viewer.isSuperAdmin && !completed ? "/setup" : "/admin");
}
