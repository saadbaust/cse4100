import type { Metadata } from "next";
import Link from "next/link";
import { EmailDialog } from "@/components/email-dialog";
import { ActionForm, Field, TextArea } from "@/components/form";
import { groupColour, OneLine, serialCell, Sheet, SheetBar, sheetLink, StatusText } from "@/components/sheet";
import { Card, EmptyState, linkClass, PageHeading } from "@/components/ui";
import { EMAIL_WORDS } from "@/lib/company-email";
import { formatDateTime } from "@/lib/dates";
import { NO_COMPANY } from "@/lib/groups";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { getEmailSigner, getEmailText, listCompanyEmails } from "@/server/services/company-email";
import { markStep } from "../teams/actions";
import { resetText, saveText } from "./actions";

export const metadata: Metadata = { title: "Emails" };

export default async function EmailsPage({ params }: PageProps<"/admin/s/[semester]/emails">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const [emails, signer] = await Promise.all([listCompanyEmails(semester, viewer), getEmailSigner(semester, viewer)]);
  const text = getEmailText(semester);
  const sent = emails.filter(({ emailedAt }) => emailedAt).length;
  const canEdit = !semester.archivedAt;
  return (
    <div className="space-y-5">
      <PageHeading title="Emails to companies">
        The app fills in your text for each group and opens it as a draft in your own Gmail. It never sends anything itself.
      </PageHeading>

      {emails.length === 0 ? (
        <EmptyState title="No approved groups yet">Each approved group gets a “Send email” button here.</EmptyState>
      ) : (
        <>
        <SheetBar
          items={[
            { label: "Groups", value: emails.length },
            { label: "Emailed", value: `${sent} / ${emails.length}`, bad: sent < emails.length },
            { label: "Without a company", value: emails.filter(({ company }) => !company).length, bad: emails.some(({ company }) => !company) },
          ]}
        />
        <Sheet label="Emails to companies">
          <thead>
            <tr>
              {["SL", "Group", "Company", "Contact person", "Email", "Status", "Send"].map((heading) => (
                <th key={heading} scope="col" className={heading === "SL" ? "text-center" : undefined}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {emails.map((email, index) => (
              <tr key={email.teamId}>
                <td className={serialCell}>{index + 1}</td>
                <td className={`font-semibold whitespace-nowrap ${groupColour(Number(email.group.replace(/\D/g, "")))}`}>
                  <Link href={`${semesterPath(semester)}/teams/${email.teamId}`} className={sheetLink}>
                    {email.group}
                  </Link>
                </td>
                <td>
                  <OneLine>{email.company || NO_COMPANY}</OneLine>
                </td>
                <td className="whitespace-nowrap text-slate-600">{email.contact}</td>
                <td>{email.to}</td>
                <td className="whitespace-nowrap">
                  {email.declinedAt ? (
                    <StatusText tone="error">Company declined</StatusText>
                  ) : email.emailedAt ? (
                    <>
                      <StatusText tone="success">Emailed</StatusText>
                      <span className="text-[11px] text-muted">{formatDateTime(email.emailedAt)}</span>
                    </>
                  ) : (
                    <StatusText tone="warning">Not emailed</StatusText>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  {email.company && !email.declinedAt && canEdit && (
                    <EmailDialog
                      inRow
                      from={viewer.email}
                      email={email}
                      look={email.emailedAt ? "quiet" : "main"}
                      markSent={email.emailedAt ? undefined : markStep.bind(null, semester.id, email.teamId, "emailed", true)}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Sheet>
        </>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Text of the email</h2>
          {canEdit ? (
            <ActionForm key={`${text.subject}${text.body}`} action={saveText.bind(null, semester.id)} submit="Save text">
              <Field label="Subject" name="subject" defaultValue={text.subject} required maxLength={200} />
              <TextArea label="Text" name="body" defaultValue={text.body} required maxLength={3000} rows={18} />
            </ActionForm>
          ) : (
            <p className="wrap-anywhere whitespace-pre-line">{text.body}</p>
          )}
        </Card>
        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Words you can use</h2>
          <p className="text-muted">Copy a word with its brackets into the subject or the text. Each group gets its own value.</p>
          <dl className="space-y-1">
            {Object.entries(EMAIL_WORDS).map(([word, meaning]) => (
              <div key={word} className="flex flex-wrap justify-between gap-x-3">
                <dt className="font-mono text-xs/5">{`{{${word}}}`}</dt>
                <dd className="text-xs/5 text-muted">{meaning}</dd>
              </div>
            ))}
          </dl>
          <p>
            {signer ? (
              <>
                Signed by <strong>{[signer.name, signer.title].filter(Boolean).join(", ")}</strong>
                {signer.phone ? `, ${signer.phone}` : ". No phone number is shown"}.
              </>
            ) : (
              "No course teacher is assigned to this semester, so the emails are signed with your name."
            )}
          </p>
          <p className="text-xs text-muted">Teachers enter their designation and phone number themselves, when they press their name at the top.</p>
          <Link href="/admin/contact" className={linkClass}>
            My contact details
          </Link>
          {canEdit && semester.emailBody && (
            <ActionForm action={resetText.bind(null, semester.id)} submit="Put the first text back" confirm="Replace your text with the first text of the app?" look="quiet" />
          )}
        </Card>
      </div>
    </div>
  );
}
