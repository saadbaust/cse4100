import { NextResponse } from "next/server";
import { currentOrigin } from "@/server/auth/origin";
import { getViewer } from "@/server/auth/viewer";
import { getSetupState } from "@/server/services/setup";

async function ownPart() {
  const viewer = await getViewer();
  if (!viewer) return "/";
  if (!viewer.isStaff) return "/team";
  return viewer.isSuperAdmin && !(await getSetupState()).completed ? "/setup" : "/admin";
}

/**
 * Everyone lands here after signing in and is sent to their own part of the app. This is not a
 * page, because a click on a half-loaded page would be lost when the redirect arrives.
 */
export async function GET() {
  // The home page explains a problem with the database.
  const path = await ownPart().catch(() => "/");
  const response = NextResponse.redirect(new URL(path, await currentOrigin()));
  response.headers.set("Cache-Control", "no-store");
  return response;
}
