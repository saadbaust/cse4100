import "server-only";
import { aliasedTable, and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { formatDateTime, formatDay, toDhakaInput } from "@/lib/dates";
import { cleanName } from "@/lib/files";
import { progressOf } from "@/lib/progress";
import { getDb } from "@/server/db";
import { activityLog, files, semesters, semesterTeachers, staff, students, teamMembers, teamNotes, teamPlacements, teams, users } from "@/server/db/schema";
import { saveNewFile } from "@/server/google/drive";
import { makeWorkbook, type Sheet, XLSX } from "@/server/xlsx";
import { logActivity } from "./activity";
import { ensureFolder } from "./drive-folders";
import { UserError } from "./errors";
import { listImportantDates, type Semester } from "./semesters";
import { getAppIdentity } from "./settings";
import { listWithTeams } from "./students";
import { groupName } from "./teams";

const when = (date: Date | null) => (date ? formatDateTime(date) : null);
const group = (number: number | null) => (number === null ? "No number" : groupName(number));

/** Everything about a semester that a person may need again. Secrets and the addresses of ID card photos are left out. */
async function readSemester(semester: Semester): Promise<Sheet[]> {
  const db = getDb();
  const leader = aliasedTable(students, "leader");
  const inSemester = eq(teams.semesterId, semester.id);
  const [people, rows, members, notes, history, dates, teachers, uploads] = await Promise.all([
    listWithTeams(semester.id, { byGroup: true }),
    db
      .select({ team: teams, placement: teamPlacements, leader: { studentId: leader.studentId, name: leader.name }, email: users.email })
      .from(teams)
      .innerJoin(teamPlacements, eq(teamPlacements.teamId, teams.id))
      .innerJoin(leader, eq(leader.id, teams.leaderStudentId))
      .leftJoin(users, eq(users.id, teams.leaderUserId))
      .where(inSemester)
      .orderBy(asc(teams.groupNumber), asc(teams.submittedAt), desc(teamPlacements.isActive), asc(teamPlacements.createdAt)),
    db
      .select({ teamId: teamMembers.teamId, studentId: students.studentId, name: students.name })
      .from(teamMembers)
      .innerJoin(students, eq(students.id, teamMembers.studentId))
      .where(inArray(teamMembers.teamId, db.select({ id: teams.id }).from(teams).where(inSemester)))
      .orderBy(asc(students.studentId)),
    db
      .select({ groupNumber: teams.groupNumber, leader: leader.studentId, text: teamNotes.text, by: users.name, at: teamNotes.createdAt })
      .from(teamNotes)
      .innerJoin(teams, eq(teams.id, teamNotes.teamId))
      .innerJoin(leader, eq(leader.id, teams.leaderStudentId))
      .innerJoin(users, eq(users.id, teamNotes.userId))
      .where(inSemester)
      .orderBy(asc(teamNotes.createdAt)),
    db
      .select({ at: activityLog.at, by: users.name, action: activityLog.action, detail: activityLog.detail })
      .from(activityLog)
      .leftJoin(users, eq(users.id, activityLog.userId))
      .where(eq(activityLog.semesterId, semester.id))
      .orderBy(asc(activityLog.at)),
    listImportantDates(semester.id),
    db
      .select({ name: users.name, shown: staff.displayName, email: users.email })
      .from(semesterTeachers)
      .innerJoin(staff, eq(staff.userId, semesterTeachers.userId))
      .innerJoin(users, eq(users.id, staff.userId))
      .where(eq(semesterTeachers.semesterId, semester.id)),
    db
      .select({ teamId: files.teamId, name: files.name })
      .from(files)
      .where(and(eq(files.semesterId, semester.id), ne(files.kind, "id-card"), isNotNull(files.checkedAt)))
      .orderBy(asc(files.name)),
  ]);
  const uploadsOf = (teamId: string) =>
    uploads
      .filter((file) => file.teamId === teamId)
      .map(({ name }) => name)
      .join("\n");
  const membersOf = (teamId: string) =>
    members
      .filter((member) => member.teamId === teamId)
      .map(({ studentId, name }) => `${studentId} ${name}`)
      .join("\n");

  return [
    {
      name: "Students",
      columns: ["Student ID", "Name", "Section", "Group", "Role", "Company", "Status"],
      rows: people.map(({ studentId, name, section, team }) => [
        studentId, name, section, team && group(team.groupNumber), team && (team.isLeader ? "Leader" : "Member"), team && team.companyName, team && team.status,
      ]),
    },
    {
      name: "Groups",
      columns: [
        "Group", "Status", "Leader ID", "Leader", "Leader phone", "Leader Google account", "Members", "Can take more", "Company", "Company now",
        "Address", "Website", "Type of work", "Contact person", "Designation", "Company email", "Company phone", "Start date", "End date",
        "Company verified", "Company emailed", "Company confirmed", "Company declined", "Documents ready", "Collected", "Uploaded files", "Registered", "Reason of rejection",
      ],
      rows: rows.map(({ team, placement, leader: person, email }) => [
        group(team.groupNumber), placement.isActive ? progressOf(team.status, placement) : "earlier company", person.studentId, person.name, team.phone, email,
        membersOf(team.id), team.canTakeMore ? "Yes" : "No", placement.companyName, placement.isActive ? "Yes" : "No",
        placement.address, placement.website, placement.typeOfWork, placement.contactName, placement.contactDesignation, placement.contactEmail,
        placement.contactPhone, formatDay(placement.startsOn), formatDay(placement.endsOn), when(placement.verifiedAt), when(placement.emailedAt),
        when(placement.confirmedAt), when(placement.declinedAt), when(placement.documentsReadyAt), when(placement.collectedAt), placement.isActive ? uploadsOf(team.id) : null, when(team.submittedAt),
        team.rejectionReason,
      ]),
    },
    {
      name: "Notes",
      columns: ["Group", "Leader ID", "Note", "Written by", "Date"],
      rows: notes.map((note) => [group(note.groupNumber), note.leader, note.text, note.by, when(note.at)]),
    },
    {
      name: "Semester",
      columns: ["What", "Value"],
      rows: [
        ["Semester", semester.name],
        ["Code", semester.courseCode],
        ["Registration opens", when(semester.registrationOpensAt)],
        ["Registration closes", when(semester.registrationClosesAt)],
        ["Documents due", when(semester.documentsDueAt)],
        ...dates.map(({ label, at }) => [label, when(at)]),
        ...teachers.map(({ name, shown, email }) => ["Course teacher", `${shown ?? name} (${email})`]),
      ],
    },
    {
      name: "History",
      columns: ["Date", "Who", "What", "Detail"],
      rows: history.map(({ at, by, action, detail }) => [when(at), by ?? "The app", action, detail]),
    },
  ];
}

export const backupFolderName = async () => `${(await getAppIdentity()).title} Backups`;

/** Makes one Excel file and saves it in its own folder, which stays when a semester is deleted. */
export async function backUpSemester(id: string, userId: string): Promise<string> {
  const [semester] = await getDb().select().from(semesters).where(eq(semesters.id, id));
  if (!semester) throw new UserError("This semester does not exist any more.");
  const folderId = await ensureFolder("backups", await backupFolderName(), null);
  const name = cleanName(`${semester.name} - ${toDhakaInput(new Date()).replace("T", " ").replace(":", ".")}`, 120) + ".xlsx";
  await saveNewFile({ name, folderId, mimeType: XLSX, data: makeWorkbook(await readSemester(semester)) });
  await logActivity(getDb(), "Made a backup", userId, { semesterId: id, detail: name });
  return name;
}

/** The newest backup of each semester. */
export async function listLastBackups() {
  const rows = await getDb()
    .selectDistinctOn([activityLog.semesterId], { semesterId: activityLog.semesterId, at: activityLog.at, name: activityLog.detail })
    .from(activityLog)
    .where(eq(activityLog.action, "Made a backup"))
    .orderBy(activityLog.semesterId, desc(activityLog.at));
  return new Map(rows.map((row) => [row.semesterId, row]));
}
