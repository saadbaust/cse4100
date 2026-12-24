import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { sheetLink } from "@/components/sheet";
import { Card, Label, linkClass, Numbers, PageHeading, quietButtonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { isReplyLate, progressOf } from "@/lib/progress";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { getCrLists } from "@/server/services/cr-lists";
import { countAssigned, groupName, listTeams } from "@/server/services/teams";

export const metadata: Metadata = { title: "Dashboard" };

type Row = Awaited<ReturnType<typeof listTeams>>[number];

/** What a teacher should look at in this approved team. */
function reasons(team: Row) {
  if (team.status !== "approved") return [];
  const progress = progressOf(team.status, team.steps);
  return [
    team.hasRequest && "Asked for a change",
    progress === "declined" && "Company declined",
    progress === "approved" && "Company not emailed",
    isReplyLate(progress, team.steps) && "No reply for 5 days",
    progress === "confirmed" && "Prepare the documents",
  ].filter((text) => text !== false);
}

function TeamList({ title, empty, teams, base, note }: { title: string; empty: string; teams: Row[]; base: string; note: (team: Row) => React.ReactNode }) {
  return (
    <Card>
      <h2 className="mb-2 text-base font-semibold">
        {title} ({teams.length})
      </h2>
      {teams.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-xs">
          {teams.slice(0, 8).map((team) => (
            <li key={team.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
              <Link href={`${base}/teams/${team.id}`} className={sheetLink}>
                {team.groupNumber !== null && <span className="mr-2 font-semibold whitespace-nowrap">{groupName(team.groupNumber)} </span>}
                {team.leader.name}
              </Link>
              <span className="flex flex-wrap gap-1 text-muted">{note(team)}</span>
            </li>
          ))}
          {teams.length > 8 && (
            <li className="py-1">
              <Link href={`${base}/teams`} className={`${sheetLink} text-brand-700`}>
                See all teams
              </Link>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}

export default async function DashboardPage({ params }: PageProps<"/admin/s/[semester]">) {
  const { semester } = await requireSemester((await params).semester);
  const [teams, count, lists] = await Promise.all([listTeams(semester.id), countAssigned(semester.id), getCrLists(semester)]);
  const base = semesterPath(semester);
  const approved = teams.filter(({ status }) => status === "approved");
  const { registrationOpensAt: opens, registrationClosesAt: closes } = semester;
  return (
    <div className="space-y-5">
      <PageHeading
        title="Dashboard"
        side={
          <Link href={`${base}/teams`} className={quietButtonClass}>
            View teams
          </Link>
        }
      >
        {opens || closes
          ? `Registration: ${opens ? formatDateTime(opens) : "no start"} → ${closes ? formatDateTime(closes) : "no end"}`
          : "No registration dates are set yet."}
      </PageHeading>
      <Numbers
        items={[
          { label: "Students in a team", value: `${count.assigned} / ${count.assigned + count.pending + count.without}` },
          { label: "Students waiting", value: count.pending },
          { label: "Students without a team", value: count.without },
          { label: "Approved teams", value: approved.length },
          { label: "Documents collected", value: `${approved.filter(({ steps }) => steps.collectedAt).length} / ${approved.length}` },
        ]}
      />
      <div className="grid items-start gap-5 md:grid-cols-2">
        <TeamList
          title="Waiting for approval"
          empty="No team is waiting."
          teams={teams.filter(({ status }) => status === "pending")}
          base={base}
          note={(team) => (team.hasConflict ? <Label tone="error">Conflict</Label> : formatDateTime(team.submittedAt))}
        />
        <TeamList
          title="To do next"
          empty="Nothing to do for the approved teams."
          teams={teams.filter((team) => reasons(team).length > 0)}
          base={base}
          note={(team) => reasons(team).join(", ")}
        />
      </div>
      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Copy for CR</h2>
        <p className="text-muted">Ready messages for the class group. They hold IDs and names, but no phone numbers or emails.</p>
        <ul className="divide-y divide-line">
          {lists.map(({ title, count: total, text }) => (
            <li key={title} className="py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <h3 className="font-medium">
                  {title} ({total})
                </h3>
                {total > 0 && <CopyButton text={text} what={title} />}
              </div>
              {total > 0 && (
                <details>
                  <summary className={`${linkClass} cursor-pointer`}>Show the message</summary>
                  <p className="max-h-80 overflow-y-auto rounded-lg bg-page p-3 wrap-anywhere whitespace-pre-wrap">{text}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
