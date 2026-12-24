import "server-only";
import { asc, eq } from "drizzle-orm";
import { formatDateTime } from "@/lib/dates";
import { groupName, NO_COMPANY } from "@/lib/groups";
import { missingFiles } from "@/lib/team-files";
import { getDb } from "@/server/db";
import { students, teamMembers, teams } from "@/server/db/schema";
import type { Semester } from "./semesters";
import { listWithTeams } from "./students";
import { listTeams } from "./teams";

const numbered = (lines: string[]) => lines.map((line, index) => `${index + 1}. ${line}`).join("\n");

/** Ready messages for the class representative. They hold IDs, names and companies, but never phone numbers or emails. */
export async function getCrLists(semester: Semester) {
  const [alone, all, members] = await Promise.all([
    listWithTeams(semester.id, { show: "without" }),
    listTeams(semester.id),
    getDb()
      .select({ teamId: teamMembers.teamId, id: students.id, studentId: students.studentId, name: students.name })
      .from(teamMembers)
      .innerJoin(students, eq(students.id, teamMembers.studentId))
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(eq(teams.semesterId, semester.id))
      .orderBy(asc(students.studentId)),
  ]);
  const pending = all.filter(({ status }) => status === "pending");
  const approved = all.filter(({ status }) => status === "approved");
  // A rejected team is left out when all its students are in another team now: nobody has to do anything.
  const isAlone = new Set(alone.map(({ id }) => id));
  const rejected = all.filter(({ id, status }) => status === "rejected" && members.some((member) => member.teamId === id && isAlone.has(member.id)));
  const withMembers = (teams: typeof all) =>
    teams.flatMap((team, index) => [
      "",
      `${index + 1}. ${team.companyName || NO_COMPANY}`,
      ...members
        .filter(({ teamId }) => teamId === team.id)
        .map(({ studentId, name }) => `   ${studentId} ${name}${studentId === team.leader.studentId ? " (leader)" : ""}`),
    ]);
  const missing = approved.flatMap((team) => {
    const titles = missingFiles(team.uploaded);
    return titles.length > 0 ? [`${groupName(team.groupNumber!)} (${team.leader.name}): ${titles.join(", ")}`] : [];
  });
  const closes = semester.registrationClosesAt;
  const due = semester.documentsDueAt;
  const free = approved.filter(({ canTakeMore }) => canTakeMore).map((team) => `${groupName(team.groupNumber!)} (${team.leader.name})`);

  const withoutTeam = [
    `${semester.name}: students without a team (${alone.length})`,
    ...(closes ? [`Registration closes: ${formatDateTime(closes)}`] : []),
    "",
    numbered(alone.map(({ studentId, name }) => `${studentId} ${name}`)),
    ...(free.length > 0 ? ["", `Teams that can take more members: ${free.join(", ")}`] : []),
  ];
  const waiting = [
    `${semester.name}: teams waiting for approval (${pending.length})`,
    "Tell the course teacher if something is wrong.",
    ...withMembers(pending),
  ];
  // The reason is only for the leader, so it is not in a message for the whole class.
  const refused = [
    `${semester.name}: rejected teams (${rejected.length})`,
    "The leader must sign in, read the reason, correct the form and send it again.",
    ...withMembers(rejected),
  ];
  const documents = [
    `${semester.name}: documents that are still missing (${missing.length} ${missing.length === 1 ? "group" : "groups"})`,
    ...(due ? [`Last date: ${formatDateTime(due)}`] : []),
    "",
    numbered(missing),
  ];
  return [
    { title: "Students without a team", count: alone.length, text: withoutTeam.join("\n") },
    { title: "Teams waiting for approval", count: pending.length, text: waiting.join("\n") },
    { title: "Rejected teams", count: rejected.length, text: refused.join("\n") },
    { title: "Groups with missing documents", count: missing.length, text: documents.join("\n") },
  ];
}
