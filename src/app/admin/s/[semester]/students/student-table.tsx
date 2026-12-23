import Link from "next/link";
import { Label } from "@/components/ui";
import type { listWithTeams } from "@/server/services/students";
import { groupName } from "@/server/services/teams";

type Row = Awaited<ReturnType<typeof listWithTeams>>[number];

/** Neighbouring groups get different colours. The group is also written, so nobody needs the colour. */
const colours = [
  "bg-[#dcfce7]",
  "bg-[#dbeafe]",
  "bg-[#fef3c7]",
  "bg-[#fce7f3]",
  "bg-[#ede9fe]",
  "bg-[#ccfbf1]",
  "bg-[#ffedd5]",
  "bg-[#e0f2fe]",
  "bg-[#fae8ff]",
  "bg-[#ecfccb]",
];

const headings = ["#", "Student ID", "Name", "Section", "Group", "Role", "Company", "Status"];

/** Looks like a spreadsheet: one line for each student, with lines between the cells. */
export function StudentTable({ students, base, canEdit }: { students: Row[]; base: string; canEdit: boolean }) {
  return (
    <div role="region" aria-label="Student list" tabIndex={0} className="relative max-h-[75vh] overflow-auto rounded-xl border border-field bg-white shadow-xs">
      <table className="w-full border-separate border-spacing-0 text-left [&_td]:border-r [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-1 [&_th]:sticky [&_th]:top-0 [&_th]:border-r [&_th]:border-b [&_th]:border-field [&_th]:bg-slate [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-xs [&_th]:font-semibold [&_th]:whitespace-nowrap">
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
          {students.map(({ id, studentId, name, section, team }, index) => (
            <tr key={id} className={team?.groupNumber ? colours[(team.groupNumber - 1) % colours.length] : undefined}>
              <td className="text-xs text-muted">{index + 1}</td>
              <td className="font-medium whitespace-nowrap">{studentId}</td>
              <td className="min-w-44">{name}</td>
              <td>{section}</td>
              <td className="whitespace-nowrap">
                {team ? (
                  <Link href={`${base}/teams/${team.id}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2 sm:min-h-6">
                    {team.status === "approved" ? groupName(team.groupNumber!) : "Waiting"}
                  </Link>
                ) : (
                  <span className="text-muted">No group</span>
                )}
              </td>
              <td>{team && (team.isLeader ? "Leader" : "Member")}</td>
              <td className="min-w-40">{team?.companyName}</td>
              <td>
                {team ? <Label tone={team.status === "approved" ? "success" : "warning"}>{team.status === "approved" ? "Approved" : "Pending"}</Label> : null}
              </td>
              {canEdit && (
                <td>
                  <Link href={`${base}/students/${id}`} className="inline-flex min-h-11 items-center underline underline-offset-2 sm:min-h-6">
                    Edit<span className="sr-only">&nbsp;{studentId}</span>
                  </Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
