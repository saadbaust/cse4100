import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Details } from "@/components/details";
import { ActionForm, Checkbox, Field, SelectField, TextArea } from "@/components/form";
import { RequestDetails } from "@/components/request-details";
import { TeamStatus } from "@/components/team-status";
import { buttonClass, Card, Label, linkClass, Message, PageHeading, quietButtonClass } from "@/components/ui";
import { usesFreeEmail } from "@/lib/contact";
import { formatDateTime, formatDay } from "@/lib/dates";
import { FORM_KINDS, type FormKind, FORMS } from "@/lib/forms";
import { isReplyLate, progressOf, type Step, stepOptions } from "@/lib/progress";
import { requireSemester } from "@/server/auth/viewer";
import { type ChangeRequest, listRequests } from "@/server/services/change-requests";
import { emailNeeded, listEmails } from "@/server/services/emails";
import { listFormFiles } from "@/server/services/forms";
import { isEmailReady } from "@/server/services/google-connections";
import { findTeam, groupName } from "@/server/services/teams";
import { acceptRequest, approve, block, declineRequest, makeFolder, markStep, reject, saveLeader, saveNote, undo, verify } from "../actions";
import { UnclearEmail } from "./unclear-email";

export const metadata: Metadata = { title: "Team" };

type Team = NonNullable<Awaited<ReturnType<typeof findTeam>>>;
type Ids = { semesterId: string; teamId: string };

const phoneLink = (phone: string) => (
  <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={linkClass}>
    {phone}
  </a>
);

function Conflicts({ conflicts, semesterId, own }: { conflicts: Team["conflicts"]; semesterId: string; own: Team }) {
  if (conflicts.length === 0) return null;
  const sides = conflicts.map((other) => ({
    key: other.id,
    title: other.groupNumber !== null && other.status === "approved" ? groupName(other.groupNumber) : "Other team",
    ...other,
  }));
  return (
    <Card className="space-y-4 border-error!">
      <h2 className="text-lg font-semibold text-error">Conflict</h2>
      <p>A student can be in only one approved team. Call both leaders before you decide.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg bg-page p-4">
          <h3 className="mb-3 font-semibold">This team</h3>
          <Details
            rows={[
              ["Leader", `${own.leader.studentId} ${own.leader.name}`],
              ["Phone", phoneLink(own.team.phone)],
              ["Company", own.placement.companyName],
              ["Sent", formatDateTime(own.team.submittedAt)],
            ]}
          />
        </div>
        {sides.map((side) => (
          <div key={side.key} className="rounded-lg bg-page p-4">
            <h3 className="mb-3 flex flex-wrap items-center gap-2 font-semibold">
              {side.title} <TeamStatus status={side.status} />
            </h3>
            <Details
              rows={[
                ["Same students", side.students.join(", ")],
                ["Leader", side.leader],
                ["Phone", phoneLink(side.phone)],
                ["Company", side.companyName],
                ["Sent", formatDateTime(side.submittedAt)],
              ]}
            />
            <Link href={`/admin/s/${semesterId}/teams/${side.id}`} className={linkClass}>
              Open the team of {side.leader}
            </Link>
          </div>
        ))}
      </div>
    </Card>
  );
}

const stepNames: Record<Step, { button: string; back: string; confirm?: string }> = {
  confirmed: { button: "The company confirmed", back: "Not confirmed yet" },
  "documents-ready": { button: "Documents are ready", back: "Documents are not ready yet" },
  collected: { button: "The team collected them", back: "Not collected yet" },
  declined: {
    button: "The company declined",
    back: "The company did not decline",
    confirm: "Mark that the company declined? The leader is then asked for a new company.",
  },
};

/** The way from the approval to the collected documents. */
function CompanySteps({ team, canEdit, ready, semesterId, teamId }: { team: Team; canEdit: boolean; ready: boolean } & Ids) {
  const { placement } = team;
  const progress = progressOf(team.team.status, placement);
  const { next, back } = stepOptions(progress);
  const needed = emailNeeded({ status: team.team.status, placement });
  const time = (date: Date | null) => date && formatDateTime(date);
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Progress</h2>
      <Details
        rows={[
          ["Company emailed", time(placement.emailedAt)],
          ["Last reminder", placement.lastEmailAt?.getTime() !== placement.emailedAt?.getTime() && time(placement.lastEmailAt)],
          ["Company confirmed", time(placement.confirmedAt)],
          ["Company declined", time(placement.declinedAt)],
          ["Documents ready", time(placement.documentsReadyAt)],
          ["Collected by the team", time(placement.collectedAt)],
        ]}
      />
      {progress === "approved" && (
        <p className="text-muted">{placement.verifiedAt ? "Next: email the company." : "Next: check the company, and mark it as verified below."}</p>
      )}
      {isReplyLate(progress, placement) && <Message tone="warning">The company has not replied for 5 days.</Message>}
      {progress === "declined" && <Message tone="info">The leader is asked to enter a new company. You get a request then.</Message>}
      {canEdit && needed && (
        <Link href={`/admin/s/${semesterId}/teams/${teamId}/email`} className={`${buttonClass} w-full sm:w-auto`}>
          {needed === "reminder" ? "Send reminder" : ready ? "Write to the company" : "Prepare the email"}
        </Link>
      )}
      {canEdit && (next.length > 0 || back) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {next.map((step) => (
            <ActionForm
              key={step}
              action={markStep.bind(null, semesterId, teamId, step, true)}
              submit={stepNames[step].button}
              confirm={stepNames[step].confirm}
              quiet={step === "declined"}
            />
          ))}
          {back && <ActionForm key={`back-${back}`} action={markStep.bind(null, semesterId, teamId, back, false)} submit={stepNames[back].back} quiet />}
        </div>
      )}
    </Card>
  );
}

/** Finished Word files, made when someone presses the button. */
function FormsToPrint({ kinds, isSuperAdmin, semesterId, teamId }: { kinds: FormKind[]; isSuperAdmin: boolean } & Ids) {
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Forms to print</h2>
      <p className="text-muted">Print the letter and the mark sheets on the pad. Print the rubrics page on normal paper, one for each student.</p>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {FORM_KINDS.filter((kind) => kinds.includes(kind)).map((kind) => (
          <a key={kind} href={`/api/forms/${semesterId}/${kind}?team=${teamId}`} className={quietButtonClass}>
            {FORMS[kind].button}
          </a>
        ))}
      </div>
      {kinds.length < FORM_KINDS.length && (
        <p className="text-muted">
          Not uploaded yet: {FORM_KINDS.filter((kind) => !kinds.includes(kind)).map((kind) => FORMS[kind].title.toLowerCase()).join(", ")}.{" "}
          {isSuperAdmin && (
            <Link href={`/admin/s/${semesterId}/settings/forms`} className={linkClass}>
              Upload the files
            </Link>
          )}
        </p>
      )}
    </Card>
  );
}

const emailStates = {
  sending: { tone: "info", text: "Sending" },
  sent: { tone: "success", text: "Sent" },
  "by-hand": { tone: "success", text: "Sent by hand" },
  failed: { tone: "error", text: "Not sent" },
  unclear: { tone: "warning", text: "Not clear" },
} as const;

function EmailList({ emails }: { emails: Awaited<ReturnType<typeof listEmails>> }) {
  if (emails.length === 0) return null;
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Emails</h2>
      <ul className="space-y-4">
        {emails.map((email) => (
          <li key={email.id} className="break-words">
            <Label tone={emailStates[email.state].tone}>{emailStates[email.state].text}</Label> {email.subject}
            <span className="block text-sm break-all text-muted">
              To {email.recipients.join(", ")}, {formatDateTime(email.at)}
            </span>
            {email.problem && <span className="block text-sm text-error">{email.problem}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Decision({ team, semesterId, teamId }: { team: Team } & Ids) {
  return (
    <>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Approve</h2>
        <ActionForm action={approve.bind(null, semesterId, teamId)} submit="Approve this team" busy="Approving…">
          <input type="hidden" name="submittedAt" value={team.team.submittedAt.toISOString()} />
          <div>
            <Checkbox name="idCard">The ID card matches the name and the ID</Checkbox>
            <Checkbox name="noObjection">The class group has no objection</Checkbox>
            <Checkbox name="companyVerified">The company is verified (you can also do this later)</Checkbox>
          </div>
        </ActionForm>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Reject</h2>
        <p className="text-muted">The photo of the ID card is deleted. The leader reads your reason, corrects the form and sends it again.</p>
        <ActionForm action={reject.bind(null, semesterId)} submit="Reject this team" busy="Rejecting…" quiet>
          <input type="hidden" name="team" value={teamId} />
          <TextArea label="Reason" name="reason" required maxLength={500} />
        </ActionForm>
      </Card>
    </>
  );
}

function OpenRequest({ request, semesterId, teamId }: { request: ChangeRequest } & Ids) {
  return (
    <Card className="space-y-4 border-info!">
      <h2 className="text-lg font-semibold">The leader asks for a change</h2>
      <RequestDetails request={request} />
      <ActionForm action={acceptRequest.bind(null, semesterId, teamId, request.id)} submit="Approve the change" busy="Saving…">
        {request.kind === "company" && <Checkbox name="companyVerified">The new company is verified</Checkbox>}
      </ActionForm>
      <details>
        <summary className={`${linkClass} cursor-pointer`}>Refuse the change</summary>
        <div className="pt-3">
          <ActionForm action={declineRequest.bind(null, semesterId, teamId, request.id)} submit="Refuse the change" quiet>
            <Field label="Reason for the leader" name="reason" required maxLength={500} />
          </ActionForm>
        </div>
      </details>
    </Card>
  );
}

export default async function TeamPage({ params }: PageProps<"/admin/s/[semester]/teams/[team]">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const found = await findTeam(semester.id, (await params).team);
  if (!found) notFound();
  const { team, placement, members, leader, login, idCard, conflicts, notes, history, knownCompany } = found;
  const [requests, emails, forms, emailReady] = await Promise.all([
    listRequests(team.id),
    listEmails(team.id),
    listFormFiles(semester.id),
    isEmailReady(),
  ]);
  const unclear = emails.find((email) => email.needsAnswer && email.placementId === placement.id);
  const ids = { semesterId: semester.id, teamId: team.id };
  const canEdit = !semester.archivedAt;
  const others = members.filter(({ id }) => id !== leader.id);

  return (
    <div className="space-y-5">
      <Link href={`/admin/s/${semester.id}/teams`} className={linkClass}>
        Back to all teams
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <PageHeading title={team.groupNumber === null ? "New team" : groupName(team.groupNumber)}>{placement.companyName}</PageHeading>
        <TeamStatus status={progressOf(team.status, placement)} />
      </div>

      {team.status === "rejected" && (
        <Message tone="info">
          Rejected{team.decidedAt && ` on ${formatDateTime(team.decidedAt)}`}. The leader can correct the form and send it again. Reason:{" "}
          <span className="break-words">{team.rejectionReason}</span>
        </Message>
      )}
      {login.blockedAt && <Message tone="warning">The leader&apos;s Google account is blocked. It can&apos;t sign in.</Message>}
      {team.status === "approved" && !team.filedAt && canEdit && (
        <Card className="space-y-3">
          <Message tone="warning">The team is approved, but its folder in Google Drive is not ready yet. Nothing was lost.</Message>
          <ActionForm action={makeFolder.bind(null, semester.id, team.id)} submit="Make the folder now" busy="Making the folder…" />
        </Card>
      )}
      {canEdit &&
        requests.filter(({ status }) => status === "open").map((request) => <OpenRequest key={request.id} request={request} {...ids} />)}

      {canEdit && unclear && <UnclearEmail semesterId={semester.id} email={unclear} />}
      {team.status === "approved" && (
        <>
          <CompanySteps team={found} canEdit={canEdit} ready={emailReady} {...ids} />
          <FormsToPrint kinds={forms.map(({ kind }) => kind)} isSuperAdmin={viewer.isSuperAdmin} {...ids} />
        </>
      )}

      <Card>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h2 className="mb-3 text-lg font-semibold">ID card of the leader</h2>
            {idCard ? (
              <a href={`/api/files/${idCard}`} target="_blank" rel="noopener" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element -- private file, checked on every request */}
                <img src={`/api/files/${idCard}`} alt="ID card sent by the leader. Opens in full size." className="max-h-96 w-full rounded-lg border border-line bg-page object-contain" />
              </a>
            ) : (
              <p className="text-muted">There is no photo. It was deleted when the team was rejected.</p>
            )}
          </div>
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Chosen by the leader</h2>
            <div className="rounded-lg bg-green-light p-4 text-lg break-words">
              <p className="font-semibold">{leader.studentId}</p>
              <p>{leader.name}</p>
            </div>
            <Details
              rows={[
                ["Phone", phoneLink(team.phone)],
                ["Google account", <span key="email" className="break-all">{login.email}</span>],
                ["Can take more members", team.canTakeMore ? "Yes" : "No"],
              ]}
            />
          </div>
        </div>
      </Card>

      <Conflicts conflicts={conflicts} semesterId={semester.id} own={found} />

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Other members</h2>
        {others.length === 0 ? (
          <p className="text-muted">None. The leader goes alone.</p>
        ) : (
          <ul className="space-y-1">
            {others.map((member) => (
              <li key={member.id} className="break-words">
                <span className="font-medium">{member.studentId}</span> {member.name}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Company</h2>
        {!placement.verifiedAt && usesFreeEmail(placement.contactEmail) && (
          <Message tone="warning">This company uses a free email address. Check that it is real.</Message>
        )}
        {!placement.verifiedAt &&
          (knownCompany ? (
            <Message tone="info">This company is already in the saved list, with this address: {knownCompany.address}</Message>
          ) : (
            <Message tone="warning">No team has used this company before.</Message>
          ))}
        <Details
          rows={[
            ["Name", placement.companyName],
            ["Address", placement.address],
            [
              "Website",
              placement.website && (
                <a href={placement.website} target="_blank" rel="noopener noreferrer" className={`${linkClass} break-all`}>
                  {placement.website}
                </a>
              ),
            ],
            ["Type of work", placement.typeOfWork],
            ["Contact person", `${placement.contactName}, ${placement.contactDesignation}`],
            ["Email", <a key="email" href={`mailto:${placement.contactEmail}`} className={`${linkClass} break-all`}>{placement.contactEmail}</a>],
            ["Phone", phoneLink(placement.contactPhone)],
            ["Dates", `${formatDay(placement.startsOn)} to ${formatDay(placement.endsOn)}`],
            ["Company check", placement.verifiedAt ? `Verified on ${formatDateTime(placement.verifiedAt)}` : "Not verified yet"],
          ]}
        />
        {canEdit && team.status === "approved" && !placement.verifiedAt && (
          <ActionForm action={verify.bind(null, semester.id, team.id)} submit="The company is verified" quiet />
        )}
      </Card>

      {canEdit && team.status === "pending" && <Decision team={found} {...ids} />}

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Private notes</h2>
        <p className="text-muted">Only teachers see these notes.</p>
        {notes.length > 0 && (
          <ul className="space-y-3">
            {notes.map((note) => (
              <li key={note.id} className="rounded-lg bg-page p-3">
                <p className="break-words whitespace-pre-line">{note.text}</p>
                <p className="mt-1 text-sm text-muted">
                  {note.by}, {formatDateTime(note.at)}
                </p>
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={saveNote.bind(null, semester.id, team.id)} submit="Add note" clearAfterSaving quiet>
            <TextArea label="New note" name="text" required maxLength={2000} />
          </ActionForm>
        )}
      </Card>

      {canEdit && (
        <Card className="py-3!">
          <details>
            <summary className={`${linkClass} cursor-pointer`}>Change the leader or the login email</summary>
            <div className="space-y-4 py-3">
              <p className="text-muted">The new Google account can open the team page at once. The old account can&apos;t open it any more.</p>
              <ActionForm action={saveLeader.bind(null, semester.id, team.id)} submit="Save leader" confirm="Change who manages this team?">
                <SelectField
                  label="Team leader"
                  name="leaderId"
                  defaultValue={leader.id}
                  options={members.map(({ id, studentId, name }) => ({ value: id, label: `${studentId} ${name}` }))}
                />
                <Field label="Leader's phone number" name="phone" type="tel" defaultValue={team.phone} required maxLength={25} />
                <Field label="Leader's Google account email" name="email" type="email" defaultValue={login.email} required maxLength={254} />
              </ActionForm>
            </div>
          </details>
        </Card>
      )}

      {canEdit && team.status === "approved" && (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Undo the approval</h2>
          <p className="text-muted">The students become free again, and the team waits for a new decision. It keeps its group number.</p>
          {placement.emailedAt && (
            <Message tone="warning">
              {placement.companyName} was already emailed about this team. If the team doesn&apos;t go there, tell the company yourself.
            </Message>
          )}
          <ActionForm
            action={undo.bind(null, semester.id, team.id, placement.emailedAt !== null)}
            submit="Undo the approval"
            busy="Undoing…"
            confirm={`${placement.emailedAt ? "The company was already emailed! " : ""}Undo the approval of this team? Its students can then be chosen by other teams.`}
            quiet
          />
        </Card>
      )}

      {canEdit && team.status !== "approved" && (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">{login.blockedAt ? "Unblock the Google account" : "Fake request?"}</h2>
          <p className="text-muted">
            {login.blockedAt
              ? "The person can sign in again."
              : "Blocking stops this Google account from signing in. A waiting registration is rejected."}
          </p>
          <ActionForm
            action={block.bind(null, semester.id, team.id, !login.blockedAt)}
            submit={login.blockedAt ? "Unblock this account" : "Block this account"}
            confirm={login.blockedAt ? undefined : `Block ${login.email}?`}
            quiet
          />
        </Card>
      )}

      <EmailList emails={emails} />

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">History</h2>
        <ul className="space-y-3">
          {history.map((entry) => (
            <li key={entry.id} className="break-words">
              {entry.action}
              {entry.detail && `: ${entry.detail}`}
              <span className="block text-sm text-muted">
                {entry.by ?? "The app"}, {formatDateTime(entry.at)}
              </span>
            </li>
          ))}
          <li>
            Last sent from {team.submittedEmail}
            <span className="block text-sm break-all text-muted">
              {formatDateTime(team.submittedAt)}, IP address {team.submittedIp ?? "unknown"}
            </span>
          </li>
        </ul>
      </Card>
    </div>
  );
}
