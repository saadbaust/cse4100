import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { ActionForm, Field, SelectField } from "@/components/form";
import { FormDownloads } from "@/components/form-downloads";
import { centerCell, codeText, groupColour, serialCell, Sheet, SheetBand, SheetBar, sheetLink, SheetTotal, StatusText, tints } from "@/components/sheet";
import { TeamStatusText } from "@/components/team-status";
import { Card, EmptyState, Message, PageHeading, quietButtonClass } from "@/components/ui";
import { formatDate, formatDay } from "@/lib/dates";
import { isReplyLate, progressOf } from "@/lib/progress";
import { missingFiles, TEAM_FILE_KINDS } from "@/lib/team-files";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { getSigners, missingSigners } from "@/server/services/forms";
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

type Row = Awaited<ReturnType<typeof listTeams>>[number];
const headings = ["SL", "Group", "Leader", "Students", "Leader phone", "Company", "Dates", "Status", "Missing", "Files", "Sent"];
const statusBands = [["pending", "Waiting for approval"], ["approved", "Approved groups"], ["rejected", "Rejected teams"]] as const;

/** Students can be named by several waiting teams, so this counts places and not people. */
const countStudents = (teams: Row[]) => {
  const sum = teams.reduce((total, team) => total + team.members, 0);
  return sum === 1 ? "1 student" : `${sum} students`;
};

function fileTint({ status, uploaded }: Row) {
  if (status !== "approved" || uploaded.length === 0) return tints.empty;
  return uploaded.length === TEAM_FILE_KINDS.length ? `${tints.green} font-bold` : `${tints.amber} font-bold`;
}

export default async function TeamsPage({ params, searchParams }: PageProps<"/admin/s/[semester]/teams">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const filter = TEAM_FILTERS.find((name) => name === query.show) ?? "all";
  const [teams, approved, count, signers] = await Promise.all([
    listTeams(semester.id, filter, search),
    listTeams(semester.id, "approved"),
    countAssigned(semester.id), getSigners(semester)]);
  const canEdit = !semester.archivedAt;
  const withoutCompany = approved.filter((team) => !team.companyName).map((team) => groupName(team.groupNumber!));
  const canReject = canEdit && teams.some((team) => team.status === "pending");
  const columns = headings.length + (canReject ? 1 : 0) + (canEdit ? 1 : 0);
  const bands = statusBands.map(([status, title]) => ({ title, rows: teams.filter((team) => team.status === status) })).filter(({ rows }) => rows.length > 0);

  return (
    <div className="space-y-5">
      <PageHeading title="Teams">Approve teams and follow their progress.</PageHeading>

      <SheetBar
        items={[
          { label: "Approved groups", value: approved.length, strong: true },
          { label: "Students assigned", value: count.assigned },
          { label: "Students pending", value: count.pending },
          { label: "Students without a team", value: count.without },
        ]}
        legend={[
          { tint: "green", label: "all files" },
          { tint: "amber", label: "some files" },
          { tint: "empty", label: "no files" },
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
              {headings.map((heading) => (
                <th key={heading} scope="col" className={["SL", "Students", "Files"].includes(heading) ? "text-center" : undefined}>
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
            {bands.map(({ title, rows }) => (
              <Fragment key={title}>
                <SheetBand columns={columns} title={title}>
                  {rows.length === 1 ? "1 team" : `${rows.length} teams`} · {countStudents(rows)}
                </SheetBand>
                {rows.map((team) => (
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
                            className="block size-6 accent-green sm:size-4"
                          />
                        )}
                      </td>
                    )}
                    <td className={serialCell}>{teams.indexOf(team) + 1}</td>
                    <td className={`font-bold whitespace-nowrap ${team.status === "approved" ? groupColour(team.groupNumber) : tints.empty}`}>
                      {team.groupNumber === null ? <span className="font-normal text-muted">None yet</span> : groupName(team.groupNumber)}
                    </td>
                    <td className="min-w-56">
                      <Link href={`${semesterPath(semester)}/teams/${team.id}`} className={sheetLink}>
                        <span className={codeText}>{team.leader.studentId}</span> {team.leader.name}
                      </Link>
                    </td>
                    <td className={centerCell}>{team.members}</td>
                    <td className="whitespace-nowrap">{team.phone}</td>
                    <td className="min-w-40">{team.companyName || NO_COMPANY}</td>
                    <td className="whitespace-nowrap">
                      {team.startsOn && (
                        <>
                          {formatDay(team.startsOn)} <span className="block">to {formatDay(team.endsOn)}</span>
                        </>
                      )}
                    </td>
                    <td>
                      <TeamStatusText status={progressOf(team.status, team.steps)} />
                      {isReplyLate(progressOf(team.status, team.steps), team.steps) && <StatusText tone="warning">No reply</StatusText>}
                      {team.hasConflict && <StatusText tone="error">Conflict</StatusText>}
                      {team.hasRequest && <StatusText tone="info">Asked for a change</StatusText>}
                    </td>
                    <td className="whitespace-nowrap">{missing(team)}</td>
                    <td className={`${centerCell} ${fileTint(team)}`} title={team.status === "approved" ? files(team) : undefined}>
                      {team.status === "approved" && `${team.uploaded.length} of ${TEAM_FILE_KINDS.length}`}
                      {team.status === "approved" && <span className="sr-only">. {files(team)}</span>}
                    </td>
                    <td className="whitespace-nowrap">{formatDate(team.submittedAt)}</td>
                    {canEdit && (
                      <td className="text-center">
                        <Link href={`${semesterPath(semester)}/teams/${team.id}/edit`} className={sheetLink}>
                          Edit<span className="sr-only">&nbsp;the team of {team.leader.studentId}</span>
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
          <SheetTotal columns={columns}>
            Total {teams.length === 1 ? "1 team" : `${teams.length} teams`} · {countStudents(teams)}
          </SheetTotal>
        </Sheet>
      )}

      {approved.length > 0 && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Print for all approved groups</h2>
          <p className="text-muted">One file with all pages, ordered by group. A PDF can take half a minute.</p>
          {withoutCompany.length > 0 && (
            <Message tone="warning">Not in the letters, because the company is missing: {withoutCompany.join(", ")}.</Message>
          )}
          <FormDownloads semester={semester} team="all" missing={missingSigners(signers)} canEnter={viewer.isAdmin} />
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
