import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SelectField } from "@/components/form";
import { FormDownloads } from "@/components/form-downloads";
import { groupColour, Sheet, sheetLink } from "@/components/sheet";
import { TeamStatus } from "@/components/team-status";
import { Card, EmptyState, Label, Message, Numbers, PageHeading, quietButtonClass } from "@/components/ui";
import { formatDate, formatDay } from "@/lib/dates";
import { isReplyLate, progressOf } from "@/lib/progress";
import { missingFiles, TEAM_FILE_KINDS } from "@/lib/team-files";
import { requireSemester } from "@/server/auth/viewer";
import { getSigners, listFormFiles, missingSigners } from "@/server/services/forms";
import { countAssigned, groupName, listTeams, NO_COMPANY, TEAM_FILTERS, type TeamFilter } from "@/server/services/teams";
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

function missing({ status, companyName, companyVerified, steps }: Awaited<ReturnType<typeof listTeams>>[number]) {
  if (status !== "approved") return "–";
  if (!companyName) return "Company";
  return [!companyVerified && "Company check", !steps.emailedAt && "Company email"].filter(Boolean).join(", ") || "–";
}

const files = ({ uploaded }: { uploaded: string[] }) => (missingFiles(uploaded).length > 0 ? `Missing: ${missingFiles(uploaded).join(", ")}` : "Everything was uploaded");

export default async function TeamsPage({ params, searchParams }: PageProps<"/admin/s/[semester]/teams">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const filter = TEAM_FILTERS.find((name) => name === query.show) ?? "all";
  const [teams, approved, count, forms, signers] = await Promise.all([
    listTeams(semester.id, filter, search),
    listTeams(semester.id, "approved"),
    countAssigned(semester.id), listFormFiles(semester.id), getSigners(semester)]);
  const canEdit = !semester.archivedAt;
  const withoutCompany = approved.filter((team) => !team.companyName).map((team) => groupName(team.groupNumber!));
  const canReject = canEdit && teams.some((team) => team.status === "pending");

  return (
    <div className="space-y-5">
      <PageHeading title="Teams">Approve teams and follow their progress.</PageHeading>

      <Numbers
        items={[
          { label: "Students assigned", value: count.assigned },
          { label: "Students pending", value: count.pending },
          { label: "Students without a team", value: count.without },
        ]}
      />

      <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,24rem)_auto_auto] sm:justify-start" role="search">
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
        <Sheet label="Teams">
          <thead>
            <tr>
              {canReject && (
                <th scope="col">
                  <span className="sr-only">Choose</span>
                </th>
              )}
              {["Group", "Leader", "Students", "Leader phone", "Company", "Dates", "Status", "Missing", "Files", "Sent"].map((heading) => (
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
            {teams.map((team) => (
              <tr key={team.id} className={team.status === "approved" ? groupColour(team.groupNumber) : undefined}>
                {canReject && (
                  <td>
                    {team.status === "pending" && (
                      <input
                        type="checkbox"
                        name="team"
                        value={team.id}
                        form="reject-teams"
                        aria-label={`Choose the team of ${team.leader.studentId}`}
                        className="block size-6 accent-green sm:size-4"
                      />
                    )}
                  </td>
                )}
                <td className="font-medium whitespace-nowrap">{team.groupNumber === null ? "None yet" : groupName(team.groupNumber)}</td>
                <td className="min-w-52">
                  <Link href={`/admin/s/${semester.id}/teams/${team.id}`} className={sheetLink}>
                    {team.leader.studentId} {team.leader.name}
                  </Link>
                </td>
                <td className="text-right">{team.members}</td>
                <td className="whitespace-nowrap">{team.phone}</td>
                <td className="min-w-40">{team.companyName || NO_COMPANY}</td>
                <td className="whitespace-nowrap">
                  {team.startsOn && `${formatDay(team.startsOn)} to ${formatDay(team.endsOn)}`}
                </td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    <TeamStatus status={progressOf(team.status, team.steps)} />
                    {isReplyLate(progressOf(team.status, team.steps), team.steps) && <Label tone="warning">No reply</Label>}
                    {team.hasConflict && <Label tone="error">Conflict</Label>}
                    {team.hasRequest && <Label tone="info">Asked for a change</Label>}
                  </span>
                </td>
                <td className="whitespace-nowrap">{missing(team)}</td>
                <td className="whitespace-nowrap" title={files(team)}>
                  {team.status === "approved" && `${team.uploaded.length} of ${TEAM_FILE_KINDS.length}`}
                  {team.status === "approved" && <span className="sr-only">. {files(team)}</span>}
                </td>
                <td className="whitespace-nowrap">{formatDate(team.submittedAt)}</td>
                {canEdit && (
                  <td>
                    <Link href={`/admin/s/${semester.id}/teams/${team.id}/edit`} className={sheetLink}>
                      Edit<span className="sr-only">&nbsp;the team of {team.leader.studentId}</span>
                    </Link>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Sheet>
      )}

      {approved.length > 0 && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Print for all approved groups</h2>
          <p className="text-muted">One file with all pages, ordered by group. A PDF can take half a minute.</p>
          {withoutCompany.length > 0 && (
            <Message tone="warning">Not in the letters, because the company is missing: {withoutCompany.join(", ")}.</Message>
          )}
          <FormDownloads semesterId={semester.id} team="all" kinds={forms.map(({ kind }) => kind)} missing={missingSigners(signers)} canUpload={viewer.isAdmin} />
        </Card>
      )}

      {canReject && (
        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Reject several teams</h2>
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
            look="danger"
          >
            <Field label="Reason" name="reason" required maxLength={500} />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
