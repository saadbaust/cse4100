import "server-only";
import { cache } from "react";
import { and, asc, eq, sql } from "drizzle-orm";
import { type EmailText, type EmailWords, fillEmail, FIRST_EMAIL } from "@/lib/company-email";
import { formatDay } from "@/lib/dates";
import { getDb } from "@/server/db";
import { semesters, semesterTeachers, staff, students, teamMembers, teamPlacements, teams, users } from "@/server/db/schema";
import type { Viewer } from "./accounts";
import { logActivity } from "./activity";
import { requireEditable, type Semester } from "./semesters";
import { getAppIdentity } from "./settings";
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

/** The course teacher of the semester. When there are several, the one who is signed in, or else the first one. */
export const getEmailSigner = cache(async (semester: Semester, viewer: Viewer) => {
  const teachers = await getDb()
    .select({
      userId: staff.userId, name: sql<string>`coalesce(${staff.displayName}, ${users.name})`, title: staff.designation,
      phone: staff.phone, showPhone: staff.showPhone, email: users.email,
    })
    .from(semesterTeachers)
    .innerJoin(staff, eq(staff.userId, semesterTeachers.userId))
    .innerJoin(users, eq(users.id, staff.userId))
    .where(eq(semesterTeachers.semesterId, semester.id))
    .orderBy(asc(staff.createdAt));
  const signer = teachers.find(({ userId }) => userId === viewer.userId) ?? teachers[0];
  if (!signer) return null;
  const { userId, name, title, phone, showPhone, email } = signer;
  // A hidden number is used only by the teacher it belongs to.
  return { name, title, phone: showPhone || userId === viewer.userId ? phone : null, email };
});

/** The finished email of each approved group. The app only shows it. The teacher sends it from Gmail. */
export async function listCompanyEmails(semester: Semester, viewer: Viewer, teamId?: string) {
  const isWanted = and(eq(teams.semesterId, semester.id), eq(teams.status, "approved"), teamId ? eq(teams.id, teamId) : undefined);
  const db = getDb();
  const [rows, members, signer, { title, department }] = await Promise.all([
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
    getEmailSigner(semester, viewer),
    getAppIdentity(),
  ]);
  const text = getEmailText(semester);
  return rows.map(({ id, groupNumber, placement }) => {
    const group = groupName(groupNumber!);
    const own = members.filter((member) => member.teamId === id);
    const words: EmailWords = {
      contact: placement.contactName,
      designation: placement.contactDesignation,
      company: placement.companyName,
      address: placement.address,
      students: own.map(({ name, studentId }, index) => `${index + 1}. ${name} - ${studentId}`).join("\n"),
      group,
      start: formatDay(placement.startsOn),
      end: formatDay(placement.endsOn),
      department: department ?? "our department",
      semester: semester.name,
      course_title: title,
      teacher: signer?.name ?? viewer.name,
      teacher_title: signer?.title ?? "",
      teacher_phone: signer?.phone ?? "",
      teacher_email: signer?.email ?? viewer.email,
    };
    return { teamId: id, group, company: placement.companyName, contact: placement.contactName, to: placement.contactEmail, emailedAt: placement.emailedAt, declinedAt: placement.declinedAt, words, ...fillEmail(text, words) };
  });
}
export type CompanyEmail = Awaited<ReturnType<typeof listCompanyEmails>>[number];
