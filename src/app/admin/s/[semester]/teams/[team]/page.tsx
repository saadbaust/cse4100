import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Details } from "@/components/details";
import { ActionForm, Checkbox, Field, SelectField, TextArea } from "@/components/form";
import { FormDownloads } from "@/components/form-downloads";
import { RequestDetails } from "@/components/request-details";
import { EmailDialog } from "@/components/email-dialog";
import { UploadedFiles } from "@/components/team-files";
import { TeamStatus } from "@/components/team-status";
import { buttonClass, Card, linkClass, Message, PageHeading, quietButtonClass } from "@/components/ui";
import { mayBeFullCompany } from "@/lib/company-name";
import { usesFreeEmail } from "@/lib/contact";
import { formatDateTime, formatDay } from "@/lib/dates";
import { isReplyLate, progressOf, type Step, stepOptions } from "@/lib/progress";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { type ChangeRequest, listRequests } from "@/server/services/change-requests";
import { type CompanyEmail, listCompanyEmails } from "@/server/services/company-email";
import { listFullCompanies } from "@/server/services/full-companies";
import { listTeamFiles } from "@/server/services/team-files";
import { getSigners, missingSigners } from "@/server/services/forms";
import { findTeam, groupName, NO_COMPANY } from "@/server/services/teams";
import { acceptRequest, approve, approveRejected, backToPending, block, declineRequest, makeFolder, markStep, reject, saveLeader, saveNote, undo, verify } from "../actions";

export const metadata: Metadata = { title: "Team" };

type Team = NonNullable<Awaited<ReturnType<typeof findTeam>>>;
type Ids = { semesterId: string; teamId: string };

const phoneLink = (phone: string) => (
  <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={linkClass}>
    {phone}
  </a>
);

function Conflicts({ conflicts, path, own }: { conflicts: Team["conflicts"]; path: string; own: Team }) {
  if (conflicts.length === 0) return null;
  const sides = conflicts.map((other) => ({
    key: other.id,
    title: other.groupNumber !== null && other.status === "approved" ? groupName(other.groupNumber) : "Other team",
    ...other,
  }));
  return (
    <Card className="space-y-4 border-error!">
      <h2 className="text-base font-semibold text-error">Conflict</h2>
      <p>A student can be in only one approved team. Call both leaders before you decide.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg bg-page p-4">
          <h3 className="mb-3 font-semibold">This team</h3>
          <Details
            rows={[
              ["Leader", `${own.leader.studentId} ${own.leader.name}`],
              ["Phone", phoneLink(own.team.phone)],
              ["Company", own.placement.companyName || NO_COMPANY],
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
                ["Company", side.companyName || NO_COMPANY],
                ["Sent", formatDateTime(side.submittedAt)],
              ]}
            />
            <Link href={`${path}/teams/${side.id}`} className={linkClass}>
              Open the team of {side.leader}
            </Link>
          </div>
        ))}
      </div>
    </Card>
  );
}

const stepNames: Record<Step, { button: string; back: string; confirm?: string }> = {
  emailed: { button: "Email sent to company", back: "Not emailed yet" },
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
function CompanySteps({ team, email, from, canEdit, semesterId, teamId }: { team: Team; email: CompanyEmail | undefined; from: string; canEdit: boolean } & Ids) {
  const { placement } = team;
  const progress = progressOf(team.team.status, placement);
  const { next, back } = stepOptions(progress);
  const time = (date: Date | null) => date && formatDateTime(date);
  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold">Progress</h2>
      <Details
        rows={[
          ["Company emailed", time(placement.emailedAt)],
          ["Company confirmed", time(placement.confirmedAt)],
          ["Company declined", time(placement.declinedAt)],
          ["Documents ready", time(placement.documentsReadyAt)],
          ["Collected by the team", time(placement.collectedAt)],
        ]}
      />
      {progress === "approved" && (
        <p className="text-muted">
          “Send email” shows the finished email and opens it in your own Gmail. If you wrote to the company in another way, only press “Email sent to
          company”.
        </p>
      )}
      {isReplyLate(progress, placement) && <Message tone="warning">The company has not replied for 5 days. Please ask again.</Message>}
      {progress === "declined" && <Message tone="info">The leader is asked to enter a new company. You get a request then.</Message>}
      {canEdit && (next.length > 0 || back) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
          {email && progress === "approved" && <EmailDialog from={from} email={email} markSent={markStep.bind(null, semesterId, teamId, "emailed", true)} />}
          {email && progress === "emailed" && <EmailDialog from={from} email={email} look="quiet" />}
          {next.map((step) => (
            <ActionForm
              key={step}
              action={markStep.bind(null, semesterId, teamId, step, true)}
              submit={stepNames[step].button}
              confirm={stepNames[step].confirm}
              look={step === "declined" ? "danger" : step === "emailed" ? "quiet" : undefined}
            />
          ))}
          {back && <ActionForm key={`back-${back}`} action={markStep.bind(null, semesterId, teamId, back, false)} submit={stepNames[back].back} look="quiet" />}
        </div>
      )}
    </Card>
  );
}

function Decision({ team, semesterId, teamId }: { team: Team } & Ids) {
  return (
    <>
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Approve</h2>
        <ActionForm action={approve.bind(null, semesterId, teamId)} submit="Approve this team" busy="Approving…">
          <input type="hidden" name="submittedAt" value={team.team.submittedAt.toISOString()} />
          <div>
            <Checkbox name="idCard">
              {team.idCard ? "The ID card matches the name and the ID" : "I checked the students myself, without an ID card photo"}
            </Checkbox>
            <Checkbox name="noObjection">The class group has no objection</Checkbox>
            <Checkbox name="companyVerified">The company is verified (you can also do this later)</Checkbox>
          </div>
        </ActionForm>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Reject</h2>
        <p className="text-muted">The photo of the ID card is deleted. The leader reads your reason, corrects the form and sends it again.</p>
        <ActionForm action={reject.bind(null, semesterId)} submit="Reject this team" busy="Rejecting…" look="danger">
          <input type="hidden" name="team" value={teamId} />
          <TextArea label="Reason" name="reason" required maxLength={500} />
        </ActionForm>
      </Card>
    </>
  );
}

/** A teacher can change a rejection into an approval. The leader has nothing to do. */
function ApproveAnyway({ team, semesterId, teamId }: { team: Team["team"] } & Ids) {
  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold">Approve anyway</h2>
      <p className="text-muted">
        The team is approved with the details on this page, and the leader doesn&apos;t send the form again. The photo of the ID card was deleted when the
        team was rejected.
      </p>
      <ActionForm
        action={approveRejected.bind(null, semesterId, teamId)}
        submit="Approve this rejected team"
        busy="Approving…"
        confirm="Approve this team without a new form from the leader?"
      >
        <input type="hidden" name="submittedAt" value={team.submittedAt.toISOString()} />
        <input type="hidden" name="rejectedAt" value={team.decidedAt?.toISOString() ?? ""} />
        <div>
          <Checkbox name="knowsTeam">I checked the students myself, without the ID card photo</Checkbox>
          <Checkbox name="noObjection">The class group has no objection</Checkbox>
          <Checkbox name="companyVerified">The company is verified (you can also do this later)</Checkbox>
        </div>
      </ActionForm>
    </Card>
  );
}

function BackToPending({ semesterId, teamId }: Ids) {
  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold">Change back to pending</h2>
      <p className="text-muted">
        The team waits for your decision again, with the same details. The reason is removed, and the leader can&apos;t change the form while it waits.
      </p>
      <ActionForm action={backToPending.bind(null, semesterId, teamId)} submit="Change to pending" look="quiet" />
    </Card>
  );
}

function OpenRequest({ request, semesterId, teamId }: { request: ChangeRequest } & Ids) {
  return (
    <Card className="space-y-4 border-info!">
      <h2 className="text-base font-semibold">The leader asks for a change</h2>
      <RequestDetails request={request} />
      <ActionForm action={acceptRequest.bind(null, semesterId, teamId, request.id)} submit="Approve the change" busy="Saving…">
        {request.kind === "company" && <Checkbox name="companyVerified">The new company is verified</Checkbox>}
      </ActionForm>
      <details>
        <summary className={`${linkClass} cursor-pointer`}>Refuse the change</summary>
        <div className="pt-3">
          <ActionForm action={declineRequest.bind(null, semesterId, teamId, request.id)} submit="Refuse the change" look="quiet">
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
  const [requests, signers, uploads, emails, full] = await Promise.all([
    listRequests(team.id),
    getSigners(semester),
    listTeamFiles(team.id),
    listCompanyEmails(semester, viewer, team.id),
    listFullCompanies(semester.id),
  ]);
  const ids = { semesterId: semester.id, teamId: team.id };
  const canEdit = !semester.archivedAt;
  const others = members.filter(({ id }) => id !== leader.id);

  const isApproved = team.status === "approved";
  const hasCompany = placement.companyName !== "";
  const editPage = `${semesterPath(semester)}/teams/${team.id}/edit`;
  // What a teacher does stands beside the details. On a phone it comes first for an approved team, and last while a decision is needed.
  const side = (
    <div className="space-y-5 lg:col-start-2 lg:row-start-1">
      {canEdit &&
        requests.filter(({ status }) => status === "open").map((request) => <OpenRequest key={request.id} request={request} {...ids} />)}

      {team.status === "approved" && (
        <>
          {hasCompany ? (
            <CompanySteps team={found} email={emails[0]} from={viewer.email} canEdit={canEdit} {...ids} />
          ) : (
            <Card className="space-y-4">
              <h2 className="text-base font-semibold">What is missing</h2>
              <p>This group has no company yet. The steps and the letter start when you enter it.</p>
              {canEdit && (
                <Link href={editPage} className={buttonClass}>
                  Enter the company
                </Link>
              )}
              {!login && <p className="text-muted">To let the leader sign in, enter the Google account under “Change the leader or the login email”.</p>}
            </Card>
          )}
          <UploadedFiles groups={uploads} />
          <Card className="space-y-4">
            <h2 className="text-base font-semibold">Forms to print</h2>
            <p className="text-muted">Print the letter and the mark sheets on the pad. Print the rubrics page on normal paper, one for each student.</p>
            <FormDownloads semester={semester} team={team.id} missing={missingSigners(signers)} canEnter={viewer.isAdmin} />
          </Card>
        </>
      )}

      {canEdit && team.status === "pending" && <Decision team={found} {...ids} />}
      {canEdit && team.status === "rejected" && !login?.blockedAt && (
        <>
          <ApproveAnyway team={team} {...ids} />
          <BackToPending {...ids} />
        </>
      )}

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
                <Field label="Leader's Google account email" name="email" type="email" defaultValue={login?.email ?? ""} required maxLength={254} />
              </ActionForm>
            </div>
          </details>
        </Card>
      )}

      {canEdit && team.status === "approved" && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Undo the approval</h2>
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
            look="danger"
          />
        </Card>
      )}

      {canEdit && team.status !== "approved" && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">{login?.blockedAt ? "Unblock the Google account" : "Fake request?"}</h2>
          <p className="text-muted">
            {login?.blockedAt
              ? "The person can sign in again."
              : "Blocking stops this Google account from signing in. A waiting registration is rejected."}
          </p>
          <ActionForm
            action={block.bind(null, semester.id, team.id, !login?.blockedAt)}
            submit={login?.blockedAt ? "Unblock this account" : "Block this account"}
            confirm={login?.blockedAt ? undefined : `Block ${login?.email}?`}
            look="quiet"
          />
        </Card>
      )}

    </div>
  );

  return (
    <div className="space-y-5">
      <Link href={`${semesterPath(semester)}/teams`} className={linkClass}>
        Back to all teams
      </Link>
      <PageHeading
        title={team.groupNumber === null ? "New team" : groupName(team.groupNumber)}
        side={
          <span className="flex flex-wrap items-center gap-3">
            <TeamStatus status={progressOf(team.status, placement)} />
            {canEdit && (
              <Link href={editPage} className={quietButtonClass}>
                Edit or delete
              </Link>
            )}
          </span>
        }
      >
        {placement.companyName || NO_COMPANY}
      </PageHeading>

      {team.status === "rejected" && (
        <Message tone="info">
          Rejected{team.decidedAt && ` on ${formatDateTime(team.decidedAt)}`}. The leader can correct the form and send it again{canEdit && !login?.blockedAt && ", or you can approve the team on this page"}. Reason:{" "}
          <span className="wrap-anywhere">{team.rejectionReason}</span>
        </Message>
      )}
      {login?.blockedAt && <Message tone="warning">The leader&apos;s Google account is blocked. It can&apos;t sign in.</Message>}
      {team.status === "approved" && !team.filedAt && canEdit && (
        <Card className="space-y-3">
          <Message tone="warning">The team is approved, but its folder in Google Drive is not ready yet. Nothing was lost.</Message>
          <ActionForm action={makeFolder.bind(null, semester.id, team.id)} submit="Make the folder now" busy="Making the folder…" />
        </Card>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        {isApproved && side}
        <div className="space-y-5 lg:col-start-1 lg:row-start-1">
      <Card>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h2 className="mb-3 text-base font-semibold">ID card of the leader</h2>
            {idCard ? (
              <a href={`/api/files/${idCard}`} target="_blank" rel="noopener" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element -- private file, checked on every request */}
                <img src={`/api/files/${idCard}`} alt="ID card sent by the leader. Opens in full size." className="max-h-96 w-full rounded-lg border border-line bg-page object-contain" />
              </a>
            ) : (
              <p className="text-muted">There is no photo.</p>
            )}
          </div>
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Team leader</h2>
            <div className="rounded-lg bg-green-light p-4 text-base wrap-anywhere">
              <p className="font-semibold">{leader.studentId}</p>
              <p>{leader.name}</p>
            </div>
            <Details
              rows={[
                ["Phone", team.phone ? phoneLink(team.phone) : "Not entered yet"],
                ["Google account", <span key="email" className="break-all">{login?.email ?? "Not entered yet"}</span>],
                ["Can take more members", team.canTakeMore ? "Yes" : "No"],
              ]}
            />
          </div>
        </div>
      </Card>

      <Conflicts conflicts={conflicts} path={semesterPath(semester)} own={found} />

      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Other members</h2>
        {others.length === 0 ? (
          <p className="text-muted">None. The leader goes alone.</p>
        ) : (
          <ul className="space-y-1">
            {others.map((member) => (
              <li key={member.id} className="wrap-anywhere">
                <span className="font-medium">{member.studentId}</span> {member.name}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Company</h2>
        {hasCompany ? (
          <>
        {team.status !== "approved" && mayBeFullCompany(placement.companyName, full.map(({ name }) => name)) && (
          <Message tone="error">This company is on the list of full companies. You can still approve the team.</Message>
        )}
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
          <ActionForm action={verify.bind(null, semester.id, team.id)} submit="The company is verified" look="quiet" />
        )}
          </>
        ) : (
          <p className="text-muted">{NO_COMPANY}.</p>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Private notes</h2>
        <p className="text-muted">Only teachers see these notes.</p>
        {notes.length > 0 && (
          <ul className="space-y-3">
            {notes.map((note) => (
              <li key={note.id} className="rounded-lg bg-page p-3">
                <p className="wrap-anywhere whitespace-pre-line">{note.text}</p>
                <p className="mt-1 text-xs text-muted">
                  {note.by}, {formatDateTime(note.at)}
                </p>
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={saveNote.bind(null, semester.id, team.id)} submit="Add note" clearAfterSaving look="quiet">
            <TextArea label="New note" name="text" required maxLength={2000} />
          </ActionForm>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">History</h2>
        <ul className="space-y-3">
          {history.map((entry) => (
            <li key={entry.id} className="wrap-anywhere">
              {entry.action}
              {entry.detail && `: ${entry.detail}`}
              <span className="block text-xs text-muted">
                {entry.by ?? "The app"}, {formatDateTime(entry.at)}
              </span>
            </li>
          ))}
          <li>
            Last sent from {team.submittedEmail}
            <span className="block text-xs break-all text-muted">
              {formatDateTime(team.submittedAt)}, IP address {team.submittedIp ?? "unknown"}
            </span>
          </li>
        </ul>
      </Card>
        </div>
        {!isApproved && side}
      </div>
    </div>
  );
}
