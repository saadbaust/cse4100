import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, Card, EmptyState, Label, linkClass, Message, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";
import { isDriveReady } from "@/server/services/google-connections";
import { listSemesters, registrationState } from "@/server/services/semesters";

export const metadata: Metadata = { title: "Semesters" };

export default async function SemestersPage() {
  const viewer = await requireStaff();
  const [semesters, driveReady] = await Promise.all([listSemesters(viewer), isDriveReady()]);
  return (
    <>
      <PageHeading title="Semesters">Choose a semester to manage.</PageHeading>
      {viewer.isSuperAdmin && (
        <Link href="/admin/semesters/new" className={`${buttonClass} mb-5`}>
          New semester
        </Link>
      )}
      {viewer.isSuperAdmin && !driveReady && (
        <div className="mb-5">
          <Message tone="warning">
            Registration stays closed until Google Drive is connected.{" "}
            <Link href="/admin/settings/drive" className={linkClass}>
              Connect Google Drive
            </Link>
          </Message>
        </div>
      )}
      {semesters.length === 0 ? (
        <EmptyState title="No semesters yet">
          {viewer.isSuperAdmin
            ? "Create the first semester to start."
            : "A super admin has to assign you to a semester. Then it will appear here."}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {semesters.map((semester) => {
            const registration = registrationState(semester, driveReady);
            return (
              <li key={semester.id}>
                <Card className="relative h-full space-y-2 hover:border-green">
                  <h2 className="text-lg font-semibold">
                    <Link href={`/admin/s/${semester.id}/teams`} className="after:absolute after:inset-0">
                      {semester.name}
                    </Link>
                  </h2>
                  {semester.archivedAt ? (
                    <Label tone="neutral">Archived</Label>
                  ) : (
                    <Label tone={semester.registrationPausedAt ? "warning" : registration.open ? "success" : "neutral"}>{registration.label}</Label>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
