import type { Metadata } from "next";
import { EmptyState, Label, linkClass, PageHeading, TableBox } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireSemester } from "@/server/auth/viewer";
import { listTeams } from "@/server/services/registration";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage({ params }: PageProps<"/admin/s/[semester]/teams">) {
  const { semester } = await requireSemester((await params).semester);
  const teams = await listTeams(semester.id);
  return (
    <>
      <PageHeading title="Teams">Approve teams and follow their progress.</PageHeading>
      {teams.length === 0 ? (
        <EmptyState title="No teams yet">Teams will appear here when leaders register.</EmptyState>
      ) : (
        <TableBox label="Teams">
          <thead>
            <tr>
              <th>Leader</th>
              <th>Members</th>
              <th>Company</th>
              <th>Sent</th>
              <th>ID card</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <tr key={team.id}>
                <td className="min-w-48">
                  <span className="font-medium">{team.leader.studentId}</span> {team.leader.name}
                </td>
                <td>{team.members}</td>
                <td className="min-w-40">{team.companyName}</td>
                <td className="whitespace-nowrap">{formatDateTime(team.submittedAt)}</td>
                <td>
                  {team.idCard && (
                    <a href={`/api/files/${team.idCard}`} target="_blank" rel="noopener" className={linkClass}>
                      Open
                      <span className="sr-only"> the ID card of {team.leader.studentId}</span>
                    </a>
                  )}
                </td>
                <td>
                  <Label tone="warning">Pending</Label>
                </td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}
    </>
  );
}
