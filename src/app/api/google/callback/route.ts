import { NextResponse } from "next/server";
import { takeConnectState } from "@/server/auth/connect-cookie";
import { currentOrigin } from "@/server/auth/origin";
import { getViewer } from "@/server/auth/viewer";
import { UserError } from "@/server/services/errors";
import { saveDriveConnection } from "@/server/services/google-connections";

/** Google sends the super admin back here after the permission page. */
export async function GET(request: Request) {
  const origin = await currentOrigin();
  const query = new URL(request.url).searchParams;
  const viewer = await getViewer();
  if (!viewer?.isSuperAdmin) return NextResponse.redirect(new URL("/", origin));

  const back = (result: string) => NextResponse.redirect(new URL(`/admin/settings/drive?result=${result}`, origin));
  if (!(await takeConnectState(query.get("state")))) return back("expired");
  const code = query.get("code");
  if (!code) return back("cancelled");
  try {
    await saveDriveConnection(code, origin, viewer.userId);
    return back("connected");
  } catch (error) {
    if (!(error instanceof UserError)) console.error("Google Drive was not connected:", error instanceof Error ? error.name : "unknown error");
    return back(error instanceof UserError && error.message.includes("not ticked") ? "not-ticked" : "failed");
  }
}
