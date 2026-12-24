import "server-only";
import { cleanName } from "@/lib/files";
import { groupName, NO_COMPANY } from "@/lib/groups";
import { type Look, makeWorkbook, type Sheet, XLSX } from "@/server/xlsx";
import type { Semester } from "./semesters";
import { listWithTeams } from "./students";

type Row = Awaited<ReturnType<typeof listWithTeams>>[number];

/** The same colours as in the lists of the app. */
const colours = ["dff2fe", "d0fae5", "ffedd4", "ede9fe", "cbfbf1", "fce7f3", "fef9c2", "e0e7ff", "ecfcca", "fae8ff"];
const body: Look = { lines: true };
const center: Look = { lines: true, center: true };
const look = { head: { bold: true, lines: true, fill: "f1f5f9" }, body };
const band: Look = { bold: true, lines: true, fill: "effaf3", color: "074322" };
const columns = ["SL", "Student ID", "Name", "Section", "Group", "Role", "Company", "Status"];

const groupOf = ({ team }: Row) => (team?.status === "approved" ? team.groupNumber : null);
const count = (rows: Row[]) => (rows.length === 1 ? "1 student" : `${rows.length} students`);

function line(row: Row, index: number) {
  const { studentId, name, section, team } = row;
  const group = groupOf(row);
  const place = group === null ? { value: team ? "Waiting" : "No group", look: body } : { value: groupName(group), look: { ...body, bold: true, fill: colours[(group - 1) % colours.length] } };
  const role = team && { value: team.isLeader ? "Leader" : "Member", look: team.isLeader ? { ...body, bold: true } : body };
  return [
    { value: index + 1, look: center }, studentId, name, { value: section, look: center }, place, role,
    team && (team.companyName || NO_COMPANY), team && (group === null ? "Pending" : "Approved"),
  ];
}

/** One Excel file with every student twice: by student ID, and by group. It holds no phone numbers and no emails. */
export async function exportStudents(semester: Semester) {
  const students = await listWithTeams(semester.id, {});
  const numbers = [...new Set(students.map(groupOf))].filter((number) => number !== null).sort((a, b) => a - b);
  const waiting = students.filter((row) => row.team && groupOf(row) === null);
  const parts = [
    ...numbers.map((number) => {
      const rows = students.filter((row) => groupOf(row) === number);
      return { title: `${groupName(number)} · ${rows[0]!.team!.companyName || NO_COMPANY}`, rows };
    }),
    // Members of the same waiting team stand together.
    { title: "Waiting for approval", rows: [...new Set(waiting.map(({ team }) => team!.id))].flatMap((id) => waiting.filter(({ team }) => team!.id === id)) },
    { title: "Without a group", rows: students.filter(({ team }) => !team) },
  ].filter(({ rows }) => rows.length > 0);
  const sheets: Sheet[] = [
    { name: "Student wise", columns, ...look, filter: true, rows: students.map(line) },
    { name: "Group wise", columns, ...look, rows: parts.flatMap(({ title, rows }) => [{ band: `${title} · ${count(rows)}`, look: band }, ...rows.map(line)]) },
  ];
  return { name: `${cleanName(`${semester.name} - Students`, 120)}.xlsx`, mimeType: XLSX, data: makeWorkbook(sheets) };
}
