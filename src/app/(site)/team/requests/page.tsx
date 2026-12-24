import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FullCompanies } from "@/components/full-companies";
import { RequestDetails } from "@/components/request-details";
import { Card, Label, linkClass, Message, PageHeading } from "@/components/ui";
import { requireUser } from "@/server/auth/viewer";
import { listRequests } from "@/server/services/change-requests";
import { listCompanyChoices } from "@/server/services/semester-companies";
import { findOwnTeam, listMembers } from "@/server/services/registration";
import { CompanyForm, MembersForm } from "@/components/team-forms";

import { sendCompany, sendMembers } from "./actions";

export const metadata: Metadata = { title: "Ask for a change" };

const states = {
  open: { tone: "warning", text: "Waiting for an answer" },
  approved: { tone: "success", text: "Approved" },
  refused: { tone: "error", text: "Refused" },
} as const;

export default async function RequestsPage() {
  const viewer = await requireUser();
  const own = await findOwnTeam(viewer.userId);
  if (own?.team.status !== "approved") redirect("/register");
  const [members, requests, choices] = await Promise.all([listMembers(own.team.id), listRequests(own.team.id), listCompanyChoices(own.semester.id)]);
  const isOpen = (kind: string) => requests.some((request) => request.kind === kind && request.status === "open");
  const replaces = <Message tone="info">You already sent such a request. A new one replaces it.</Message>;

  return (
    <div className="max-w-2xl space-y-5">
      <Link href="/team" className={linkClass}>
        Back to your team
      </Link>
      <FullCompanies names={choices.full} registered />
      <PageHeading title="Ask for a change">Nothing changes until a course teacher agrees.</PageHeading>

      {requests.length > 0 && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Your requests</h2>
          <ul className="divide-y divide-line">
            {requests.map((request) => (
              <li key={request.id} className="space-y-3 py-4">
                <Label tone={states[request.status].tone}>{states[request.status].text}</Label>
                <RequestDetails request={request} />
                {request.answer && <p className="wrap-anywhere">Answer: {request.answer}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <details>
          <summary className={`${linkClass} cursor-pointer`}>Add or remove members</summary>
          <div className="space-y-4 pt-3">
            {isOpen("members") && replaces}
            <MembersForm members={members} leaderId={own.team.leaderStudentId} send={sendMembers} submit="Send request" saved="Your request was sent." />
          </div>
        </details>
      </Card>
      <Card>
        <details>
          <summary className={`${linkClass} cursor-pointer`}>Go to another company</summary>
          <div className="space-y-4 pt-3">
            {isOpen("company") && replaces}
            <CompanyForm choices={choices} forLeader send={sendCompany} titles={["New company", "Dates"]} submit="Send request" saved="Your request was sent." />
          </div>
        </details>
      </Card>
    </div>
  );
}
