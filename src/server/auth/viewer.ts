import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { databaseState } from "@/lib/environment";
import { findViewer, type Viewer } from "@/server/services/accounts";
import { findSemester } from "@/server/services/semesters";
import { sessionOptions } from "./options";

export const VIEW_COOKIE = "view-as";

/** A super admin can look at the app with fewer rights. The server then really refuses the rest, so the view is true. */
function applyView(viewer: Viewer, view: string | undefined): Viewer {
  if (view !== "admin" && view !== "teacher") return { ...viewer, view: "super-admin" };
  return { ...viewer, isSuperAdmin: false, isAdmin: view === "admin", view };
}

/** The signed-in person with their current rights, read from the database on every request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (databaseState(process.env) !== "available") return null;
  const session: unknown = await getServerSession(await sessionOptions());
  const userId = z.object({ userId: z.uuid() }).safeParse(session).data?.userId;
  const viewer = userId ? await findViewer(userId) : null;
  return viewer?.isSuperAdmin ? applyView(viewer, (await cookies()).get(VIEW_COOKIE)?.value) : viewer;
});

/** For the header, which must still appear when the database is down. */
export async function getViewerOrNull() {
  try {
    return await getViewer();
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<Viewer> {
  return (await getViewer()) ?? redirect("/");
}

/** Others see "not found", so the app does not reveal what exists. */
export async function requireStaff(): Promise<Viewer> {
  const viewer = await requireUser();
  return viewer.isStaff ? viewer : notFound();
}

/** Admins and super admins. */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireUser();
  return viewer.isAdmin ? viewer : notFound();
}

/** Only for the setup. */
export async function requireSuperAdmin(): Promise<Viewer> {
  const viewer = await requireUser();
  return viewer.isSuperAdmin ? viewer : notFound();
}

/** The semester in the address, only if this person may see it. */
export async function requireSemester(id: string) {
  const viewer = await requireStaff();
  return { viewer, semester: (await findSemester(viewer, id)) ?? notFound() };
}
