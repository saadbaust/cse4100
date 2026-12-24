import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Details } from "@/components/details";
import { StatusMark } from "@/components/status-mark";
import { HandInNote } from "@/components/team-files";
import { buttonClass, Card, Message, PageHeading } from "@/components/ui";
import { formatDateTime, formatDay } from "@/lib/dates";
import { progressOf } from "@/lib/progress";
import { FullCompanies } from "@/components/full-companies";
import { SemesterInfo } from "@/components/semester-info";
import { requireUser } from "@/server/auth/viewer";
import { findOwnTeam, listMembers } from "@/server/services/registration";
import { describeSemester } from "@/server/services/semesters";
import { getSigners } from "@/server/services/forms";
import { listTeamFiles } from "@/server/services/team-files";
import { groupName, NO_COMPANY } from "@/lib/groups";
import { UploadItem } from "./upload-item";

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
  const [members, uploads, { teacher }, info] = await Promise.all([listMembers(team.id), listTeamFiles(team.id), getSigners(semester), describeSemester(semester)]);
  const leader = members.find(({ id }) => id === team.leaderStudentId);
  const progress = progressOf("approved", placement) as keyof typeof now;
  const { emailedAt, documentsReadyAt } = placement;
  const steps = [
    { title: "Application", done: true, text: "Approved" },
    { title: "Company email", done: emailedAt !== null, text: emailedAt ? "Sent" : "Pending" },
    { title: "Documents", done: documentsReadyAt !== null, text: documentsReadyAt ? "Ready" : "Pending" },
  ];

  return (
    <div className="space-y-5">
    <FullCompanies names={info.fullCompanies} registered />
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
      <PageHeading title={groupName(team.groupNumber!)}>{semester.name}</PageHeading>
      <Message tone={progress === "declined" ? "warning" : "success"}>
        <strong className="block text-base">{now[progress].title}</strong>
        {now[progress].text}
      </Message>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Team</h2>
          <Details
            rows={[
              ["Group", groupName(team.groupNumber!)],
              ["Semester", semester.name],
              ["Leader", leader && `${leader.studentId} ${leader.name}`],
              ["Leader's phone", team.phone],
            ]}
          />
        </Card>
        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Progress</h2>
          <ol className="space-y-2">
            {steps.map(({ title, done, text }, index) => (
              <li key={title} className="flex items-center justify-between gap-3">
                <span className="font-medium">
                  {index + 1}. {title}
                </span>
                <StatusMark done={done} text={text} />
              </li>
            ))}
          </ol>
        </Card>
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Company</h2>
          <Details
            rows={[
              ["Name", placement.companyName || NO_COMPANY],
              ["Address", placement.address],
              ["Contact person", placement.contactName && `${placement.contactName}, ${placement.contactDesignation}`],
              ["Dates", placement.startsOn && `${formatDay(placement.startsOn)} to ${formatDay(placement.endsOn)}`],
            ]}
          />
        </Card>
        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Members</h2>
          <ul className="space-y-1">
            {members.map((member) => (
              <li key={member.id} className="wrap-anywhere">
                <span className="font-medium">{member.studentId}</span> {member.name}
                {member.id === team.leaderStudentId && <span className="text-muted"> (leader)</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card className="space-y-5">
        <h2 className="text-base font-semibold">After the visit</h2>
        <HandInNote teacher={teacher.name} />
        {semester.documentsDueAt && (
          <p>
            Last date: <strong>{formatDateTime(semester.documentsDueAt)}</strong>
          </p>
        )}
        <ol className="divide-y divide-line">
          {uploads.map(({ kind, files }, index) => (
            <UploadItem key={kind} number={index + 1} kind={kind} files={files} />
          ))}
        </ol>
      </Card>
      <Link href="/team/requests" className={buttonClass}>
        {progress === "declined" ? "Enter a new company" : "Ask for a change"}
      </Link>
      </div>
      <SemesterInfo semester={info} />
    </div>
    </div>
  );
}
