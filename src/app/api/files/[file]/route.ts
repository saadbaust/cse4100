import { databaseState } from "@/lib/environment";
import { getViewer } from "@/server/auth/viewer";
import { UserError } from "@/server/services/errors";
import { findFile, openFile } from "@/server/services/files";

const text = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Files in Drive are never public. They pass through here after a permission check. */
export async function GET(_request: Request, { params }: RouteContext<"/api/files/[file]">) {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  const file = viewer && (await findFile(viewer, (await params).file));
  if (!file) return text("Not found", 404);
  try {
    return new Response(await openFile(file), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof UserError) return text(error.message, 503);
    throw error;
  }
}
