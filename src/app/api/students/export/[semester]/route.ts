import { databaseState } from "@/lib/environment";
import { getViewer } from "@/server/auth/viewer";
import { attachment } from "@/server/file-name";
import { findSemester } from "@/server/services/semesters";
import { exportStudents } from "@/server/services/student-export";

/** The student list as an Excel file, for the teachers of this semester. */
export async function GET(_request: Request, { params }: RouteContext<"/api/students/export/[semester]">) {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  const semester = viewer && (await findSemester(viewer, (await params).semester));
  if (!semester) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const file = await exportStudents(semester);
  return new Response(new Uint8Array(file.data), {
    headers: { "Content-Type": file.mimeType, "Content-Disposition": attachment(file.name), "Cache-Control": "private, no-store" },
  });
}
