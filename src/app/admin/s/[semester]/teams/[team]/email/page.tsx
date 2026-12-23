import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Checkbox } from "@/components/form";
import { Card, EmptyState, linkClass, Message, PageHeading, quietButtonClass } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";
import { listEmails, prepareCompanyEmail } from "@/server/services/emails";
import { isEmailReady } from "@/server/services/google-connections";
import { UnclearEmail } from "../unclear-email";
import { sendEmail, sentByHand } from "../../actions";
import { EmailForm } from "./email-form";

export const metadata: Metadata = { title: "Email to the company" };

export default async function CompanyEmailPage({ params, searchParams }: PageProps<"/admin/s/[semester]/teams/[team]/email">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const { with: chosen = [] } = await searchParams;
  const [email, ready] = await Promise.all([
    prepareCompanyEmail(semester, (await params).team, [chosen].flat(), viewer.userId),
    isEmailReady(),
  ]);
  if (!email) notFound();
  const { team } = email;
  const [last] = (await listEmails(team.id)).filter(({ placementId }) => placementId === team.placement.id);
  const isSending = last && (last.state === "sending" || last.state === "unclear") && ["company", "reminder"].includes(last.kind);

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={`/admin/s/${semester.id}/teams/${team.id}`} className={linkClass}>
        Back to the team
      </Link>
      <PageHeading title={email.kind === "reminder" ? "Remind the company" : "Email to the company"}>{team.placement.companyName}</PageHeading>

      {isSending ? (
        <UnclearEmail semesterId={semester.id} email={last} />
      ) : email.kind === null || semester.archivedAt ? (
        <EmptyState title={team.placement.emailedAt ? "The company was emailed" : "No email can be sent now"}>
          {team.placement.emailedAt
            ? "You can send a reminder when there is no reply for 5 days."
            : "The team must be approved, and the company must be verified."}
        </EmptyState>
      ) : (
        <>
          {last?.state === "failed" && <Message tone="error">The last try did not work: {last.problem}</Message>}
          {!ready && (
            <Message tone="warning">
              No email account is connected, so the app can&apos;t send this. You can copy the text, send it yourself and press “Mark as sent”.{" "}
              {viewer.isSuperAdmin && (
                <Link href="/admin/settings/email" className={linkClass}>
                  Connect the email account
                </Link>
              )}
            </Message>
          )}
          {email.others.length > 0 && (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Other teams with this company</h2>
              <p className="text-muted">You can introduce them in the same email. Choose them first, because the text is written again.</p>
              <form>
                {email.others.map((other) => (
                  <Checkbox key={other.id} name="with" value={other.id} defaultChecked={email.chosenIds.includes(other.id)}>
                    {other.name} <span className="break-all text-muted">({other.email})</span>
                  </Checkbox>
                ))}
                <button type="submit" className={`${quietButtonClass} mt-3`}>
                  Update the text
                </button>
              </form>
            </Card>
          )}
          <Card>
            <EmailForm
              key={email.chosenIds.join()}
              kind={email.kind}
              teamIds={email.chosenIds}
              to={email.to}
              subject={email.subject}
              body={email.body}
              canSend={ready}
              send={sendEmail.bind(null, semester.id)}
              sentByHand={sentByHand.bind(null, semester.id)}
            />
          </Card>
        </>
      )}
    </div>
  );
}
