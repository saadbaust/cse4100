import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Details } from "@/components/details";
import { buttonClass, Card, Message, PageHeading } from "@/components/ui";
import { formatDateTime, formatDay } from "@/lib/dates";
import { requireUser } from "@/server/auth/viewer";
import { findOwnTeam, listMembers } from "@/server/services/registration";
import { groupName } from "@/server/services/teams";

export const metadata: Metadata = { title: "Your team" };

export default async function TeamPage() {
  const viewer = await requireUser();
  const own = await findOwnTeam(viewer.userId);
  if (own?.team.status !== "approved") redirect("/register");
  const { team, placement, semester } = own;
  const members = await listMembers(team.id);

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title={groupName(team.groupNumber!)}>{semester.name}</PageHeading>
      <Message tone="success">
        <strong className="block text-lg">Your team is approved.</strong>
        Your course teacher now contacts the company. You don&apos;t have to do anything until then.
      </Message>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Members</h2>
        <ul className="space-y-1">
          {members.map((member) => (
            <li key={member.id} className="break-words">
              <span className="font-medium">{member.studentId}</span> {member.name}
              {member.id === team.leaderStudentId && <span className="text-muted"> (leader)</span>}
            </li>
          ))}
        </ul>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Company</h2>
        <Details
          rows={[
            ["Name", placement.companyName],
            ["Address", placement.address],
            ["Contact person", `${placement.contactName}, ${placement.contactDesignation}`],
            ["Dates", `${formatDay(placement.startsOn)} to ${formatDay(placement.endsOn)}`],
            ["Documents due", semester.documentsDueAt && formatDateTime(semester.documentsDueAt)],
          ]}
        />
      </Card>
      <Link href="/team/requests" className={buttonClass}>
        Ask for a change
      </Link>
    </div>
  );
}
