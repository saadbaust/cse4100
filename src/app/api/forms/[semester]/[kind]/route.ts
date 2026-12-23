import { databaseState } from "@/lib/environment";
import { formKindSchema } from "@/lib/forms";
import { getViewer } from "@/server/auth/viewer";
import { attachment } from "@/server/file-name";
import { UserError } from "@/server/services/errors";
import { type Download, fillTeamForm, readFormFile } from "@/server/services/forms";
import { findSemester } from "@/server/services/semesters";

const text = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** With "?team=…" the form is filled in for this team. Without it, this is the file as it was uploaded. */
export async function GET(request: Request, { params }: RouteContext<"/api/forms/[semester]/[kind]">) {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  const { semester: id, kind: name } = await params;
  const kind = formKindSchema.safeParse(name).data;
  const semester = viewer && kind && (await findSemester(viewer, id));
  if (!semester) return text("Not found", 404);
  const team = new URL(request.url).searchParams.get("team");
  let file: Download | null;
  try {
    file = team === null || kind === "rubrics" ? await readFormFile(semester.id, kind) : await fillTeamForm(semester, kind, team);
  } catch (error) {
    if (error instanceof UserError) return text(error.message, 422);
    throw error;
  }
  if (!file) return text("Not found", 404);
  return new Response(new Uint8Array(file.data), {
    headers: { "Content-Type": file.mimeType, "Content-Disposition": attachment(file.name), "Cache-Control": "private, no-store" },
  });
}
