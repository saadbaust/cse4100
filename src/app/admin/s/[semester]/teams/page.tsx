import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SelectField } from "@/components/form";
import { TeamStatus } from "@/components/team-status";
import { Card, EmptyState, Label, linkClass, PageHeading, quietButtonClass, TableBox } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { isReplyLate, progressOf } from "@/lib/progress";
import { requireSemester } from "@/server/auth/viewer";
import { countAssigned, groupName, listTeams, TEAM_FILTERS, type TeamFilter } from "@/server/services/teams";
import { reject } from "./actions";

export const metadata: Metadata = { title: "Teams" };

const filterNames: Record<TeamFilter, string> = {
  all: "All teams",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  requests: "Asked for a change",
  "no-reply": "No reply from the company",
};

function missing({ status, companyVerified, steps }: Awaited<ReturnType<typeof listTeams>>[number]) {
  if (status !== "approved") return "–";
  return [!companyVerified && "Company check", !steps.emailedAt && "Company email"].filter(Boolean).join(", ") || "–";
}

export default async function TeamsPage({ params, searchParams }: PageProps<"/admin/s/[semester]/teams">) {
  const { semester } = await requireSemester((await params).semester);
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const filter = TEAM_FILTERS.find((name) => name === query.show) ?? "all";
  const [teams, count] = await Promise.all([listTeams(semester.id, filter, search), countAssigned(semester.id)]);
  const canReject = !semester.archivedAt && teams.some((team) => team.status === "pending");

  return (
    <div className="space-y-5">
      <PageHeading title="Teams">Approve teams and follow their progress.</PageHeading>

      <dl className="grid grid-cols-3 gap-3">
        {[
          ["Assigned", count.assigned],
          ["Pending", count.pending],
          ["Without a team", count.without],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col justify-between rounded-xl border border-line bg-white p-3 sm:p-5">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <form className="grid items-end gap-3 sm:grid-cols-[1fr_auto_auto]" role="search">
        <Field label="Search by ID, name, company or group" name="q" type="search" defaultValue={search} maxLength={100} />
        <SelectField
          label="Show"
          name="show"
          defaultValue={filter}
          options={TEAM_FILTERS.map((value) => ({ value, label: filterNames[value] }))}
        />
        <button type="submit" className={quietButtonClass}>
          Search
        </button>
      </form>

      {teams.length === 0 ? (
        search || filter !== "all" ? (
          <EmptyState title="No team found">Check the spelling, or choose “All teams”.</EmptyState>
        ) : (
          <EmptyState title="No teams yet">Teams will appear here when leaders register.</EmptyState>
        )
      ) : (
        <TableBox label="Teams">
          <thead>
            <tr>
              {canReject && (
                <th scope="col">
                  <span className="sr-only">Choose</span>
                </th>
              )}
              <th scope="col">Group</th>
              <th scope="col">Leader</th>
              <th scope="col">Company</th>
              <th scope="col">Status</th>
              <th scope="col">Missing</th>
              <th scope="col">Sent</th>
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <tr key={team.id}>
                {canReject && (
                  <td>
                    {team.status === "pending" && (
                      <input
                        type="checkbox"
                        name="team"
                        value={team.id}
                        form="reject-teams"
                        aria-label={`Choose the team of ${team.leader.studentId}`}
                        className="block size-6 accent-green"
                      />
                    )}
                  </td>
                )}
                <td className="whitespace-nowrap">{team.groupNumber === null ? "None yet" : groupName(team.groupNumber)}</td>
                <td className="min-w-52">
                  <Link href={`/admin/s/${semester.id}/teams/${team.id}`} className={linkClass}>
                    {team.leader.studentId} {team.leader.name}
                  </Link>
                  <span className="block text-sm text-muted">{team.members === 1 ? "1 student" : `${team.members} students`}</span>
                </td>
                <td className="min-w-40">{team.companyName}</td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    <TeamStatus status={progressOf(team.status, team.steps)} />
                    {isReplyLate(progressOf(team.status, team.steps), team.steps) && <Label tone="warning">No reply</Label>}
                    {team.hasConflict && <Label tone="error">Conflict</Label>}
                    {team.hasRequest && <Label tone="info">Asked for a change</Label>}
                  </span>
                </td>
                <td className="whitespace-nowrap">{missing(team)}</td>
                <td className="whitespace-nowrap">{formatDateTime(team.submittedAt)}</td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}

      {canReject && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Reject several teams</h2>
          <p className="text-muted">
            Tick the teams in the table and write one reason for all of them. Their ID card photos are deleted, and the leaders can
            correct the form.
          </p>
          <ActionForm
            id="reject-teams"
            action={reject.bind(null, semester.id)}
            submit="Reject the ticked teams"
            busy="Rejecting…"
            confirm="Reject all ticked teams?"
            clearAfterSaving
            quiet
          >
            <Field label="Reason" name="reason" required maxLength={500} />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
