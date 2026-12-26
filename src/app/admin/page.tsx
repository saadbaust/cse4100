import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, EmptyState, Label, linkClass, Message, PageHeading, quietButtonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { semesterPath } from "@/lib/semester-address";
import { requireStaff } from "@/server/auth/viewer";
import { isDriveReady } from "@/server/services/google-connections";
import { listSemesters, registrationState } from "@/server/services/semesters";
import { countBySemester } from "@/server/services/teams";

export const metadata: Metadata = { title: "Semesters" };

export default async function SemestersPage() {
  const viewer = await requireStaff();
  const [semesters, driveReady] = await Promise.all([listSemesters(viewer), isDriveReady()]);
  const counts = await countBySemester(semesters.map(({ id }) => id));
  const current = semesters.find((semester) => !semester.archivedAt)?.id;
  const date = (value: Date | null) => (value ? formatDateTime(value) : "Not set");
  return (
    <div className="space-y-5">
      <PageHeading
        title={`Welcome, ${viewer.name}`}
        side={
          viewer.isAdmin && (
            <Link href="/admin/semesters" className={quietButtonClass}>
              Manage semesters
            </Link>
          )
        }
      >
        Choose a semester. Everything about it is inside.
      </PageHeading>
      {!driveReady && (
        <Message tone="warning">
          Registration stays closed until Google Drive is connected.{" "}
          {viewer.isAdmin ? (
            <Link href="/admin/settings/drive" className={linkClass}>
              Connect Google Drive
            </Link>
          ) : (
            "Please ask an admin."
          )}
        </Message>
      )}
      <h2 className="font-semibold tracking-wide text-muted uppercase">Semesters</h2>
      {semesters.length === 0 ? (
        <EmptyState title="No semesters yet">
          {viewer.isAdmin ? "Create the first semester to start." : "Please ask an admin to assign you to one."}
          {viewer.isSuperAdmin && (
            <>
              {" "}
              You moved from another hosting?{" "}
              <Link href="/admin/backup" className={linkClass}>
                Restore a backup
              </Link>
            </>
          )}
        </EmptyState>
      ) : (
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {semesters.map((semester) => {
            const registration = registrationState(semester, driveReady);
            const count = counts.get(semester.id);
            const isCurrent = semester.id === current;
            const rows: [string, React.ReactNode][] = [
              ["Registration opens", date(semester.registrationOpensAt)],
              ["Registration closes", date(semester.registrationClosesAt)],
              ["Students", count?.students ?? 0],
              ["Approved teams", count?.approved ?? 0],
              ["Waiting for approval", count?.pending ?? 0],
            ];
            return (
              <li
                key={semester.id}
                className={`flex flex-col rounded-xl p-5 ${isCurrent ? "border-3 border-green-line bg-green-tint" : "border border-line bg-white shadow-sm"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-semibold wrap-anywhere">{semester.name}</h3>
                  {semester.archivedAt ? (
                    <Label tone="error">Locked</Label>
                  ) : (
                    <Label tone={semester.registrationPausedAt ? "warning" : registration.open ? "success" : "neutral"}>
                      {registration.label.replace("Registration is ", "").replace(/^./, (letter) => letter.toUpperCase())}
                    </Label>
                  )}
                </div>
                {isCurrent && <p className="text-xs font-medium text-green">Current semester</p>}
                <dl className="my-3 space-y-1">
                  {rows.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-muted">{label}</dt>
                      <dd className="text-right">{value}</dd>
                    </div>
                  ))}
                </dl>
                <Link href={semesterPath(semester)} className={`${isCurrent ? buttonClass : quietButtonClass} mt-auto`}>
                  Open<span className="sr-only">&nbsp;{semester.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
