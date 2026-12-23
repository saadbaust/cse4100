import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { Card, linkClass, Message, PageHeading } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireSemester } from "@/server/auth/viewer";
import { isDriveReady } from "@/server/services/google-connections";
import { listImportantDates, registrationState } from "@/server/services/semesters";
import { listPeople } from "@/server/services/staff";
import { SemesterFields } from "../../../semesters/semester-fields";
import { addDate, archive, removeDate, resume, saveSemester } from "./actions";

export const metadata: Metadata = { title: "Semester settings" };

export default async function SemesterSettingsPage({ params }: PageProps<"/admin/s/[semester]/settings">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const [dates, people, driveReady] = await Promise.all([listImportantDates(semester.id), listPeople(), isDriveReady()]);
  const teachers = people.filter((person) => person.semesters.some(({ id }) => id === semester.id));
  const canEdit = viewer.isSuperAdmin && !semester.archivedAt;
  const show = (date: Date | null) => (date ? formatDateTime(date) : "Not set");

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="Semester settings">
        {canEdit ? "Dates, code and registration for this semester." : "Only a super admin can change these settings."}
      </PageHeading>

      {canEdit && !driveReady && (
        <Message tone="warning">
          Registration stays closed until Google Drive is connected, whatever you choose here.{" "}
          <Link href="/admin/settings/drive" className={linkClass}>
            Connect Google Drive
          </Link>
        </Message>
      )}

      {canEdit && semester.registrationPausedAt && (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Registration is paused</h2>
          <p className="text-muted">After you resume, another {semester.registrationsPerHour} teams can register within an hour.</p>
          <ActionForm action={resume.bind(null, semester.id)} submit="Resume registration" busy="Resuming…" />
        </Card>
      )}

      <Card>
        {canEdit ? (
          <ActionForm action={saveSemester.bind(null, semester.id)} submit="Save settings">
            <SemesterFields values={semester} />
          </ActionForm>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2">
            {[
              ["Code", semester.courseCode],
              ["Registration", registrationState(semester, driveReady).label],
              ["Registration opens", show(semester.registrationOpensAt)],
              ["Registration closes", show(semester.registrationClosesAt)],
              ["Documents due", show(semester.documentsDueAt)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      <Card className="space-y-2">
        <h2 className="text-lg font-semibold">Emails and printed forms</h2>
        <div className="flex flex-wrap gap-x-6">
          <Link href={`/admin/s/${semester.id}/settings/emails`} className={linkClass}>
            Email texts
          </Link>
          <Link href={`/admin/s/${semester.id}/settings/forms`} className={linkClass}>
            Printed forms
          </Link>
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Other important dates</h2>
        <p className="text-muted">Shown on the home page with the dates above.</p>
        {dates.length > 0 && (
          <ul className="divide-y divide-line">
            {dates.map((date) => (
              <li key={date.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  <span className="block font-medium">{date.label}</span>
                  <span className="text-muted">{formatDateTime(date.at)}</span>
                </span>
                {canEdit && (
                  <ActionForm
                    action={removeDate.bind(null, semester.id, date.id)}
                    submit="Remove"
                    busy="Removing…"
                    confirm={`Remove “${date.label}”?`}
                    quiet
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={addDate.bind(null, semester.id)} submit="Add date" clearAfterSaving quiet>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="What happens" name="label" required maxLength={80} />
              <Field label="Date and time" name="at" type="datetime-local" required />
            </div>
          </ActionForm>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Course teachers</h2>
        {teachers.length > 0 ? (
          <ul className="space-y-2">
            {teachers.map((person) => (
              <li key={person.userId} className="break-words">
                {person.name} <span className="text-muted">({person.email})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">Nobody is assigned yet, so the home page shows no contact details.</p>
        )}
        {viewer.isSuperAdmin && (
          <Link href="/admin/people" className={linkClass}>
            Add or assign people
          </Link>
        )}
      </Card>

      {canEdit && (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Archive this semester</h2>
          <p className="text-muted">Do this when everything is finished. It becomes read-only and can&apos;t be opened again.</p>
          <ActionForm
            action={archive.bind(null, semester.id)}
            submit="Archive semester"
            busy="Archiving…"
            confirm={`Archive “${semester.name}” permanently? Nothing in it can be changed afterwards.`}
            quiet
          />
        </Card>
      )}
    </div>
  );
}
