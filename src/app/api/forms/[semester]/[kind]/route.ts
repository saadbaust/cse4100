import { databaseState } from "@/lib/environment";
import { formKindSchema } from "@/lib/forms";
import { getViewer } from "@/server/auth/viewer";
import { attachment } from "@/server/file-name";
import { UserError } from "@/server/services/errors";
import { asPdf, type Download, fillForms, readFormFile } from "@/server/services/forms";
import { findSemester } from "@/server/services/semesters";

const text = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Making a PDF of many pages takes Google some time. */
export const maxDuration = 60;

/** "?team=…" fills the form in for one team, or for "all". Without it, this is the file as it was uploaded. "&as=pdf" makes a PDF. */
export async function GET(request: Request, { params }: RouteContext<"/api/forms/[semester]/[kind]">) {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  const { semester: id, kind: name } = await params;
  const kind = formKindSchema.safeParse(name).data;
  const semester = viewer && kind && (await findSemester(viewer, id));
  if (!semester) return text("Not found", 404);
  const query = new URL(request.url).searchParams;
  const team = query.get("team");
  let file: Download | null;
  try {
    file = team === null || kind === "rubrics" ? await readFormFile(semester.id, kind) : await fillForms(semester, kind, team);
    if (file && query.get("as") === "pdf") file = await asPdf(file);
  } catch (error) {
    if (error instanceof UserError) return text(error.message, 422);
    throw error;
  }
  if (!file) return text("Not found", 404);
  return new Response(new Uint8Array(file.data), {
    headers: { "Content-Type": file.mimeType, "Content-Disposition": attachment(file.name), "Cache-Control": "private, no-store" },
  });
}
