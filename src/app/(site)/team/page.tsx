import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Details } from "@/components/details";
import { buttonClass, Card, Message, PageHeading } from "@/components/ui";
import { formatDateTime, formatDay } from "@/lib/dates";
import { progressOf } from "@/lib/progress";
import { SemesterInfo } from "@/components/semester-info";
import { requireUser } from "@/server/auth/viewer";
import { findOwnTeam, listMembers } from "@/server/services/registration";
import { describeSemester } from "@/server/services/semesters";
import { groupName, NO_COMPANY } from "@/server/services/teams";

export const metadata: Metadata = { title: "Your team" };

/** What the leader should know or do now. */
const now = {
  approved: { title: "Your team is approved.", text: "Your course teacher now contacts the company. You don't have to do anything until then." },
  emailed: { title: "The company was asked.", text: "Your course teacher waits for the answer. You don't have to do anything now." },
  confirmed: { title: "The company said yes.", text: "Your course teacher now prepares the signed documents." },
  "documents-ready": { title: "Collect your documents.", text: "The signed letter and the evaluation forms are ready. Get them from your course teacher." },
  collected: { title: "Go to the company.", text: "Take the signed letter and the evaluation forms with you on the first day." },
  declined: { title: "The company said no.", text: "Your team stays together. Please look for another company and enter it here." },
};

export default async function TeamPage() {
  const viewer = await requireUser();
  const own = await findOwnTeam(viewer.userId);
  if (own?.team.status !== "approved") redirect("/register");
  const { team, placement, semester } = own;
  const members = await listMembers(team.id);
  const progress = progressOf("approved", placement) as keyof typeof now;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
      <div className="space-y-5">
      <PageHeading title={groupName(team.groupNumber!)}>{semester.name}</PageHeading>
      <Message tone={progress === "declined" ? "warning" : "success"}>
        <strong className="block text-base">{now[progress].title}</strong>
        {now[progress].text}
      </Message>
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Members</h2>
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
        <h2 className="text-base font-semibold">Company</h2>
        <Details
          rows={[
            ["Name", placement.companyName || NO_COMPANY],
            ["Address", placement.address],
            ["Contact person", placement.contactName && `${placement.contactName}, ${placement.contactDesignation}`],
            ["Dates", placement.startsOn && `${formatDay(placement.startsOn)} to ${formatDay(placement.endsOn)}`],
            ["Documents due", semester.documentsDueAt && formatDateTime(semester.documentsDueAt)],
          ]}
        />
      </Card>
      <Link href="/team/requests" className={buttonClass}>
        {progress === "declined" ? "Enter a new company" : "Ask for a change"}
      </Link>
      </div>
      <SemesterInfo semester={await describeSemester(semester)} />
    </div>
  );
}
