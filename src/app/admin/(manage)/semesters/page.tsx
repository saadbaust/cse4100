import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { buttonClass, Card, Label, linkClass, PageHeading, quietButtonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { semesterPath, settingsPath } from "@/lib/semester-address";
import { requireAdmin } from "@/server/auth/viewer";
import { isDriveReady } from "@/server/services/google-connections";
import { listSemesters, registrationState, suggestedSettings } from "@/server/services/semesters";
import { countBySemester } from "@/server/services/teams";
import { create, lock, remove } from "./actions";
import { SemesterFields } from "./semester-fields";

export const metadata: Metadata = { title: "Manage semesters" };

export default async function ManageSemestersPage() {
  const viewer = await requireAdmin();
  const [semesters, suggested, driveReady] = await Promise.all([listSemesters(viewer), suggestedSettings(), isDriveReady()]);
  const counts = await countBySemester(semesters.map(({ id }) => id));
  return (
    <div className="space-y-5">
      <PageHeading title="Manage semesters">Create, change, lock and delete semesters. Times are Bangladesh time.</PageHeading>

      <Card>
        <h2 className="mb-3 text-base font-semibold">Create a new semester</h2>
        <ActionForm action={create} submit="Create semester" clearAfterSaving>
          <SemesterFields values={suggested} />
        </ActionForm>
        <p className="mt-3 text-xs text-muted">The code, the hourly limit and the email text are copied from the last semester.</p>
      </Card>

      <ul className="space-y-5">
        {semesters.map((semester) => {
          const registration = registrationState(semester, driveReady);
          const count = counts.get(semester.id);
          const isLocked = semester.archivedAt !== null;
          return (
            <li key={semester.id}>
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold wrap-anywhere">
                    {semester.name}
                    {isLocked ? <Label tone="error">Locked</Label> : <Label tone={registration.open ? "success" : "neutral"}>{registration.label}</Label>}
                  </h2>
                  <p className="text-muted">
                    Students: {count?.students ?? 0} · Approved teams: {count?.approved ?? 0} · Waiting: {count?.pending ?? 0}
                  </p>
                </div>
                <p className="text-muted">
                  Registration: {semester.registrationOpensAt ? formatDateTime(semester.registrationOpensAt) : "no start"} →{" "}
                  {semester.registrationClosesAt ? formatDateTime(semester.registrationClosesAt) : "no end"}
                </p>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
                  <Link href={settingsPath(semester)} className={buttonClass}>
                    {isLocked ? "View settings" : "Edit settings"}
                    <span className="sr-only">&nbsp;of {semester.name}</span>
                  </Link>
                  <Link href={`${semesterPath(semester)}/students`} className={quietButtonClass}>
                    Students<span className="sr-only">&nbsp;of {semester.name}</span>
                  </Link>
                  <ActionForm
                    action={lock.bind(null, semester.id, !isLocked)}
                    submit={isLocked ? "Unlock" : "Lock"}
                    confirm={isLocked ? undefined : `Lock “${semester.name}”? It can then be read, but nobody can change it until you unlock it.`}
                    look="quiet"
                  />
                </div>
                {isLocked && (
                  <details>
                    <summary className={`${linkClass} cursor-pointer text-error!`}>Delete this semester</summary>
                    <div className="space-y-3 pt-3">
                      <p className="max-w-3xl">
                        This deletes its students, teams and dates from the app for ever. Its folder in Google Drive goes to
                        the trash, where Google keeps it for 30 days.
                      </p>
                      <ActionForm action={remove.bind(null, semester.id)} submit="Delete for ever" busy="Deleting…" look="danger" inline>
                        <Field label={`Type the name to confirm: ${semester.name}`} name="name" required maxLength={200} autoComplete="off" />
                      </ActionForm>
                    </div>
                  </details>
                )}
                {!isLocked && <p className="text-xs text-muted">To delete a semester, lock it first.</p>}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
