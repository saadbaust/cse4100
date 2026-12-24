import Link from "next/link";
import { Fragment } from "react";
import { centerCell, codeText, groupColour, OneLine, serialCell, Sheet, SheetBand, sheetButton, sheetLink, SheetTotal, StatusText } from "@/components/sheet";
import type { listWithTeams } from "@/server/services/students";
import { groupName, NO_COMPANY } from "@/server/services/teams";
import { move } from "./actions";
import { GroupSelect } from "./group-select";

type Row = Awaited<ReturnType<typeof listWithTeams>>[number];
type Props = { students: Row[]; groups: { id: string; groupNumber: number }[]; semesterId: string; path: string; canEdit: boolean; /** Puts a green line above each group. */ byGroup: boolean };

const headings = ["SL", "Student ID", "Name", "Sec", "Group", "Role", "Company", "Status"];
const approvedTeam = ({ team }: Row) => (team?.status === "approved" ? team : null);
const count = (rows: Row[]) => (rows.length === 1 ? "1 student" : `${rows.length} students`);

export function StudentTable({ students, groups, semesterId, path: base, canEdit, byGroup }: Props) {
  const options = groups.map(({ id, groupNumber }) => ({ id, name: groupName(groupNumber) }));
  const columns = headings.length + (canEdit ? 1 : 0);
  // The list is already in the order of the groups. Students who wait or have no group come last, together.
  const bands = byGroup ? [...new Set(students.map((row) => approvedTeam(row)?.id))].map((id) => students.filter((row) => approvedTeam(row)?.id === id)) : [students];
  const serial = new Map(bands.flat().map((row, index) => [row.id, index + 1]));
  return (
    <Sheet label="Student list">
      <thead>
        <tr>
          {headings.map((heading) => (
            <th key={heading} scope="col" className={["SL", "Sec"].includes(heading) ? "text-center" : undefined}>
              {heading}
            </th>
          ))}
          {canEdit && (
            <th scope="col">
              <span className="sr-only">Change</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {bands.map((rows) => {
          const group = byGroup ? approvedTeam(rows[0]!) : null;
          return (
            <Fragment key={group?.id ?? "rest"}>
              {byGroup && (
                <SheetBand columns={columns} title={group ? groupName(group.groupNumber!) : "Without a group"}>
                  {group ? `${group.companyName || NO_COMPANY} · ${count(rows)}` : count(rows)}
                </SheetBand>
              )}
              {rows.map(({ id, studentId, name, section, team }) => {
                const current = team?.status === "approved" ? team : null;
                const none = team && !current ? "Waiting" : "No group";
                return (
                  <tr key={id}>
                    <td className={serialCell}>{serial.get(id)}</td>
                    <td className={codeText}>{studentId}</td>
                    <td>
                      <OneLine>{name}</OneLine>
                    </td>
                    <td className={centerCell}>{section}</td>
                    <td className={`whitespace-nowrap ${canEdit && !current?.isLeader ? "p-0!" : "font-semibold"} ${groupColour(current?.groupNumber) ?? ""}`}>
                      {canEdit && !current?.isLeader ? (
                        <GroupSelect
                          // A saved change starts the field again with the new group.
                          key={current?.id ?? "none"}
                          student={studentId}
                          current={current?.id ?? ""}
                          none={none}
                          groups={options}
                          move={move.bind(null, semesterId, id)}
                        />
                      ) : current ? (
                        groupName(current.groupNumber!)
                      ) : (
                        <span className="font-normal text-slate-500">{none}</span>
                      )}
                    </td>
                    <td className={team?.isLeader ? "font-semibold" : "text-slate-600"}>{team && (team.isLeader ? "Leader" : "Member")}</td>
                    <td>
                      {team && (
                        <Link href={`${base}/teams/${team.id}`} className={sheetLink}>
                          <OneLine className="max-w-64">{team.companyName || NO_COMPANY}</OneLine>
                        </Link>
                      )}
                    </td>
                    <td>{team && <StatusText tone={current ? "success" : "warning"}>{current ? "Approved" : "Pending"}</StatusText>}</td>
                    {canEdit && (
                      <td className="text-center">
                        <Link href={`${base}/students/${id}`} className={sheetButton}>
                          Edit<span className="sr-only">&nbsp;{studentId}</span>
                        </Link>
                      </td>
                    )}
                  </tr>
                );
              })}
            </Fragment>
          );
        })}
      </tbody>
      <SheetTotal columns={columns}>Total {count(students)}</SheetTotal>
    </Sheet>
  );
}
