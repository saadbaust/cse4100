import { NextResponse } from "next/server";
import { takeConnectState } from "@/server/auth/connect";
import { currentOrigin } from "@/server/auth/origin";
import { getViewer } from "@/server/auth/viewer";
import { UserError } from "@/server/services/errors";
import { saveConnection } from "@/server/services/google-connections";

/** Google sends the super admin back here after the permission page. */
export async function GET(request: Request) {
  const origin = await currentOrigin();
  const query = new URL(request.url).searchParams;
  const viewer = await getViewer();
  if (!viewer?.isSuperAdmin) return NextResponse.redirect(new URL("/", origin));

  const state = query.get("state");
  const purpose = await takeConnectState(state);
  // The start of the state only chooses the page that explains the problem.
  const page = purpose ?? (state?.startsWith("email.") ? "email" : "drive");
  const back = (result: string) => NextResponse.redirect(new URL(`/admin/settings/${page}?result=${result}`, origin));
  if (!purpose) return back("expired");
  const code = query.get("code");
  if (!code) return back("cancelled");
  try {
    await saveConnection(purpose, code, origin, viewer.userId);
    return back("connected");
  } catch (error) {
    if (!(error instanceof UserError)) console.error("Google was not connected:", error instanceof Error ? error.name : "unknown error");
    return back(error instanceof UserError && error.message.includes("not ticked") ? "not-ticked" : "failed");
  }
}
