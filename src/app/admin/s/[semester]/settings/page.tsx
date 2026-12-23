import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SelectField } from "@/components/form";
import { Card, linkClass, Message, PageHeading } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireSemester } from "@/server/auth/viewer";
import { isDriveReady } from "@/server/services/google-connections";
import { listImportantDates, registrationState } from "@/server/services/semesters";
import { listPeople } from "@/server/services/staff";
import { SemesterFields } from "../../../semesters/semester-fields";
import { addDate, archive, assignTeacher, removeDate, resume, saveSemester, unassignTeacher } from "./actions";

export const metadata: Metadata = { title: "Semester settings" };

export default async function SemesterSettingsPage({ params }: PageProps<"/admin/s/[semester]/settings">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const [dates, people, driveReady] = await Promise.all([listImportantDates(semester.id), listPeople(), isDriveReady()]);
  const teachers = people.filter((person) => person.semesters.some(({ id }) => id === semester.id));
  const canEdit = !semester.archivedAt;
  const others = people.filter((person) => !teachers.includes(person));
  const canAssign = canEdit && viewer.isAdmin;
  const show = (date: Date | null) => (date ? formatDateTime(date) : "Not set");

  return (
    <div className="space-y-5">
      <PageHeading title="Semester settings">
        Dates, code and registration for this semester.
      </PageHeading>

      {canEdit && !driveReady && (
        <Message tone="warning">
          Registration stays closed until Google Drive is connected, whatever you choose here.{" "}
          {viewer.isAdmin ? (
            <Link href="/admin/settings/drive" className={linkClass}>
              Connect Google Drive
            </Link>
          ) : (
            "Please ask an admin."
          )}
        </Message>
      )}

      {canEdit && semester.registrationPausedAt && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Registration is paused</h2>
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
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Other important dates</h2>
        <p className="text-muted">Shown to the team leaders with the dates above.</p>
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
                    look="danger"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={addDate.bind(null, semester.id)} submit="Add date" clearAfterSaving look="quiet">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="What happens" name="label" required maxLength={80} />
              <Field label="Date and time" name="at" type="datetime-local" required />
            </div>
          </ActionForm>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Course teachers</h2>
        {teachers.length > 0 ? (
          <ul className="space-y-2">
            {teachers.map((person) => (
              <li key={person.userId} className="flex flex-wrap items-center justify-between gap-2 break-words">
                <span>
                  {person.name} <span className="break-all text-muted">({person.email})</span>
                </span>
                {canAssign && (
                  <ActionForm action={unassignTeacher.bind(null, semester.id, person.userId)} submit="Remove" confirm={`Take this semester away from ${person.name}?`} look="danger" />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">Nobody is assigned yet, so leaders see no contact details.</p>
        )}
        {canAssign && others.length > 0 && (
          <ActionForm action={assignTeacher.bind(null, semester.id)} submit="Assign" look="quiet" inline>
            <SelectField
              label="Assign a course teacher"
              name="person"
              options={others.map(({ userId, name, email }) => ({ value: userId, label: `${name} (${email})` }))}
            />
          </ActionForm>
        )}
        {canAssign && (
          <Link href="/admin/people" className={linkClass}>
            Add a new person
          </Link>
        )}
      </Card>
      </div>

      {canEdit && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Archive this semester</h2>
          <p className="text-muted">Do this when everything is finished. It becomes read-only and can&apos;t be opened again.</p>
          <ActionForm
            action={archive.bind(null, semester.id)}
            submit="Archive semester"
            busy="Archiving…"
            confirm={`Archive “${semester.name}” permanently? Nothing in it can be changed afterwards.`}
            look="danger"
          />
        </Card>
      )}
    </div>
  );
}
