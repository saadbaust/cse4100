import { databaseState } from "@/lib/environment";
import { getViewer } from "@/server/auth/viewer";
import { UserError } from "@/server/services/errors";
import { searchSemester, searchStudents } from "@/server/services/registration";
import { findSemester } from "@/server/services/semesters";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The searchable dropdown. Leaders search in their own semester, and teachers name the semester. */
export async function GET(request: Request) {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  if (!viewer) return reply({ error: "Please sign in again." }, 401);
  try {
    const query = new URL(request.url).searchParams;
    const [text, semesterId] = [query.get("q") ?? "", query.get("semester")];
    if (semesterId === null) return reply({ students: await searchStudents(text, viewer.userId) });
    const semester = await findSemester(viewer, semesterId);
    return semester ? reply({ students: await searchSemester(semester.id, text) }) : reply({ error: "Not found" }, 404);
  } catch (error) {
    if (error instanceof UserError) return reply({ error: error.message }, 403);
    throw error;
  }
}
