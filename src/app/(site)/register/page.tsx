import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, Field } from "@/components/form";
import { Card, EmptyState, Label, Message, PageHeading } from "@/components/ui";
import { FullCompanies } from "@/components/full-companies";
import { SemesterInfo } from "@/components/semester-info";
import { formatDateTime, formatDay } from "@/lib/dates";
import { requireUser } from "@/server/auth/viewer";
import { describeSemester, getPublicSemester } from "@/server/services/semesters";
import { findOwnTeam, getRegistration } from "@/server/services/registration";
import { enterCode } from "./actions";
import { RegistrationForm } from "./registration-form";

export const metadata: Metadata = { title: "Register your team" };

type Sent = Extract<Awaited<ReturnType<typeof getRegistration>>, { step: "pending" | "approved" }>;

function SentRegistration({ team, placement, members }: Omit<Sent, "step">) {
  const leader = members.find(({ id }) => id === team.leaderStudentId);
  const others = members.filter(({ id }) => id !== team.leaderStudentId);
  return (
    <div className="space-y-5">
      <PageHeading title="Waiting for approval">Your registration was sent on {formatDateTime(team.submittedAt)}.</PageHeading>
      <Card className="space-y-3">
        <Label tone="warning">Pending</Label>
        <p>
          A course teacher now checks your ID card, your team and the company. <strong>You don&apos;t have to do anything.</strong> Come
          back to this page to see the answer.
        </p>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">What you sent</h2>
        <dl className="space-y-4 wrap-anywhere">
          <div>
            <dt className="text-xs text-muted">Team leader</dt>
            <dd className="font-medium">
              {leader?.studentId} {leader?.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Other members</dt>
            <dd className="font-medium">
              {others.length === 0 && "None"}
              {others.map((member) => (
                <span key={member.id} className="block">
                  {member.studentId} {member.name}
                </span>
              ))}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Can take more members</dt>
            <dd className="font-medium">{team.canTakeMore ? "Yes" : "No"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Your phone</dt>
            <dd className="font-medium">{team.phone}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Company</dt>
            <dd className="font-medium">{placement.companyName}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Dates</dt>
            <dd className="font-medium">
              {formatDay(placement.startsOn)} to {formatDay(placement.endsOn)}
            </dd>
          </div>
        </dl>
        <p className="text-muted">Is something wrong? Tell your course teacher. Their contact details are below.</p>
      </Card>
    </div>
  );
}

export default async function RegisterPage() {
  const viewer = await requireUser();
  const registration = await getRegistration(viewer.userId);
  if (registration.step === "approved") redirect("/team");
  const own = await findOwnTeam(viewer.userId);
  const semester = own ? await describeSemester(own.semester) : await getPublicSemester();
  return (
    <div className="space-y-5">
      {semester && <FullCompanies names={semester.fullCompanies} registered={registration.step === "pending"} />}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
        <RegisterContent registration={registration} email={viewer.email} />
        {semester && <SemesterInfo semester={semester} />}
      </div>
    </div>
  );
}

function RegisterContent({ registration, email }: { registration: Awaited<ReturnType<typeof getRegistration>>; email: string }) {
  if (registration.step === "approved") return null;
  if (registration.step === "pending") return <SentRegistration {...registration} />;

  if (registration.step === "form" && registration.previous) {
    const { team, placement, members } = registration.previous;
    const leader = members.find(({ id }) => id === team.leaderStudentId) ?? null;
    return (
      <div className="max-w-2xl space-y-5">
        <PageHeading title="Please correct your registration">A course teacher could not approve it yet.</PageHeading>
        <Message tone="warning">
          <strong className="block">What the teacher wrote:</strong>
          <span className="wrap-anywhere whitespace-pre-line">{team.rejectionReason}</span>
        </Message>
        <p>
          Your earlier answers are filled in. Correct what is wrong, choose the photo of your ID card again, and send the form. The
          earlier photo was deleted.
        </p>
        <RegistrationForm
          email={email}
          choices={registration.choices}
          previous={{
            leader,
            members: members.filter(({ id }) => id !== leader?.id),
            phone: team.phone,
            canTakeMore: team.canTakeMore,
            placement,
          }}
        />
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <PageHeading title="Register your team">Only the team leader fills in this form, once for the whole team.</PageHeading>
      {registration.step === "closed" && (
        <EmptyState title={registration.label}>
          The dates are on this page. If you have a question, ask your course teacher.
        </EmptyState>
      )}
      {registration.step === "code" && (
        <Card>
          <ActionForm action={enterCode} submit="Continue" busy="Checking…">
            <Field
              label="Course code"
              hint="Your course teacher tells you the code."
              name="code"
              required
              maxLength={100}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </ActionForm>
        </Card>
      )}
      {registration.step === "form" && <RegistrationForm email={email} previous={null} choices={registration.choices} />}
    </div>
  );
}
