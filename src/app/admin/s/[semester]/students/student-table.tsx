import Link from "next/link";
import { groupColour, Sheet, sheetLink } from "@/components/sheet";
import { Label } from "@/components/ui";
import type { listWithTeams } from "@/server/services/students";
import { groupName, NO_COMPANY } from "@/server/services/teams";
import { move } from "./actions";
import { GroupSelect } from "./group-select";

type Row = Awaited<ReturnType<typeof listWithTeams>>[number];
type Props = { students: Row[]; groups: { id: string; groupNumber: number }[]; semesterId: string; canEdit: boolean };

const headings = ["#", "Student ID", "Name", "Section", "Group", "Role", "Company", "Status"];

export function StudentTable({ students, groups, semesterId, canEdit }: Props) {
  const base = `/admin/s/${semesterId}`;
  const options = groups.map(({ id, groupNumber }) => ({ id, name: groupName(groupNumber) }));
  return (
    <Sheet label="Student list">
      <thead>
        <tr>
          {headings.map((heading) => (
            <th key={heading} scope="col">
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
        {students.map(({ id, studentId, name, section, team }, index) => {
          const current = team?.status === "approved" ? team : null;
          const none = team && !current ? "Waiting" : "No group";
          return (
            <tr key={id} className={groupColour(current?.groupNumber)}>
              <td className="text-xs text-muted">{index + 1}</td>
              <td className="font-medium whitespace-nowrap">{studentId}</td>
              <td className="min-w-44">{name}</td>
              <td>{section}</td>
              <td className="whitespace-nowrap">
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
                  <span className="font-medium">{groupName(current.groupNumber!)}</span>
                ) : (
                  <span className="text-muted">{none}</span>
                )}
              </td>
              <td>{team && (team.isLeader ? "Leader" : "Member")}</td>
              <td className="min-w-40">
                {team && (
                  <Link href={`${base}/teams/${team.id}`} className={sheetLink}>
                    {team.companyName || NO_COMPANY}
                  </Link>
                )}
              </td>
              <td>{team ? <Label tone={current ? "success" : "warning"}>{current ? "Approved" : "Pending"}</Label> : null}</td>
              {canEdit && (
                <td>
                  <Link href={`${base}/students/${id}`} className={sheetLink}>
                    Edit<span className="sr-only">&nbsp;{studentId}</span>
                  </Link>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </Sheet>
  );
}
