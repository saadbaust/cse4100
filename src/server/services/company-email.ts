import "server-only";
import { and, eq } from "drizzle-orm";
import { type EmailText, fillEmail, FIRST_EMAIL } from "@/lib/company-email";
import { formatDay } from "@/lib/dates";
import { getDb } from "@/server/db";
import { semesters, students, teamMembers, teamPlacements, teams } from "@/server/db/schema";
import type { Viewer } from "./accounts";
import { logActivity } from "./activity";
import { requireEditable, type Semester } from "./semesters";
import { getAppIdentity } from "./settings";
import { getOwnContact } from "./staff";
import { groupName } from "./teams";

export const getEmailText = ({ emailSubject, emailBody }: Semester): EmailText =>
  emailSubject && emailBody ? { subject: emailSubject, body: emailBody } : FIRST_EMAIL;

/** Null puts the first text back. */
export async function saveEmailText(semesterId: string, text: EmailText | null, userId: string) {
  await getDb().transaction(async (tx) => {
    await requireEditable(tx, semesterId, "update");
    await tx.update(semesters).set({ emailSubject: text?.subject ?? null, emailBody: text?.body ?? null }).where(eq(semesters.id, semesterId));
    await logActivity(tx, "Changed the email to companies", userId, { semesterId });
  });
}

/** The finished email of each approved group. The app only shows it. The teacher sends it from Gmail. */
export async function listCompanyEmails(semester: Semester, viewer: Viewer, teamId?: string) {
  const isWanted = and(eq(teams.semesterId, semester.id), eq(teams.status, "approved"), teamId ? eq(teams.id, teamId) : undefined);
  const db = getDb();
  const [rows, members, sender, { department }] = await Promise.all([
    db
      .select({ id: teams.id, groupNumber: teams.groupNumber, placement: teamPlacements })
      .from(teams)
      .innerJoin(teamPlacements, and(eq(teamPlacements.teamId, teams.id), teamPlacements.isActive))
      .where(isWanted)
      .orderBy(teams.groupNumber),
    db
      .select({ teamId: teamMembers.teamId, name: students.name, studentId: students.studentId })
      .from(teamMembers)
      .innerJoin(students, eq(students.id, teamMembers.studentId))
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(isWanted)
      .orderBy(students.studentId),
    getOwnContact(viewer.userId),
    getAppIdentity(),
  ]);
  const text = getEmailText(semester);
  return rows.map(({ id, groupNumber, placement }) => {
    const group = groupName(groupNumber!);
    const own = members.filter((member) => member.teamId === id);
    const email = fillEmail(text, {
      contact: placement.contactName,
      designation: placement.contactDesignation,
      company: placement.companyName,
      address: placement.address,
      students: own.map(({ name, studentId }, index) => `${index + 1}. ${name} (ID ${studentId})`).join("\n"),
      group,
      start: formatDay(placement.startsOn),
      end: formatDay(placement.endsOn),
      department: department ?? "our department",
      semester: semester.name,
      teacher: sender.name,
      teacher_title: sender.designation ?? "",
    });
    return { teamId: id, group, company: placement.companyName, contact: placement.contactName, to: placement.contactEmail, emailedAt: placement.emailedAt, declinedAt: placement.declinedAt, ...email };
  });
}
export type CompanyEmail = Awaited<ReturnType<typeof listCompanyEmails>>[number];
