import { databaseState } from "@/lib/environment";
import { getViewer } from "@/server/auth/viewer";
import { listExportFiles } from "@/server/services/export";

/** The list for the zip. Each file then passes through /api/files with its own permission check. */
export async function GET() {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  const headers = { "Cache-Control": "private, no-store" };
  if (!viewer?.isSuperAdmin) return Response.json({ error: "Not found" }, { status: 404, headers });
  return Response.json(await listExportFiles(viewer.userId), { headers });
}
