import { databaseState } from "@/lib/environment";
import { getViewer } from "@/server/auth/viewer";
import { UserError } from "@/server/services/errors";
import { searchStudents } from "@/server/services/registration";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The searchable dropdown for team leaders. It searches in their own semester. */
export async function GET(request: Request) {
  const viewer = databaseState(process.env) === "available" ? await getViewer() : null;
  if (!viewer) return reply({ error: "Please sign in again." }, 401);
  try {
    return reply({ students: await searchStudents(new URL(request.url).searchParams.get("q") ?? "", viewer.userId) });
  } catch (error) {
    if (error instanceof UserError) return reply({ error: error.message }, 403);
    throw error;
  }
}
