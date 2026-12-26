import { databaseState } from "@/lib/environment";
import { getViewer } from "@/server/auth/viewer";
import { attachment } from "@/server/file-name";
import { UserError } from "@/server/services/errors";
import { exportDatabase } from "@/server/services/export";

const text = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export const maxDuration = 60;

/** The whole database as one file. Only for super admins, because it has the data of every semester. */
export async function GET() {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  if (!viewer?.isSuperAdmin) return text("Not found", 404);
  try {
    const { name, data } = await exportDatabase(viewer.userId);
    // Sent in pieces, because Vercel refuses a single answer above 4.5 MB.
    return new Response(new Blob([new Uint8Array(data)]).stream(), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": attachment(name), "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof UserError) return text(error.message, 503);
    throw error;
  }
}
