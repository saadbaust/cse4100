import type { Metadata } from "next";
import Link from "next/link";
import { Card, Label, linkClass, Numbers, PageHeading, quietButtonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { isReplyLate, progressOf } from "@/lib/progress";
import { requireSemester } from "@/server/auth/viewer";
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
        <ul>
          {teams.slice(0, 8).map((team) => (
            <li key={team.id} className="flex flex-wrap items-center justify-between gap-x-3">
              <Link href={`${base}/teams/${team.id}`} className={linkClass}>
                {team.groupNumber !== null && `${groupName(team.groupNumber)}, `}
                {team.leader.name}
              </Link>
              <span className="flex flex-wrap gap-1 text-xs text-muted">{note(team)}</span>
            </li>
          ))}
          {teams.length > 8 && (
            <li>
              <Link href={`${base}/teams`} className={linkClass}>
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
  const [teams, count] = await Promise.all([listTeams(semester.id), countAssigned(semester.id)]);
  const base = `/admin/s/${semester.id}`;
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
    </div>
  );
}
