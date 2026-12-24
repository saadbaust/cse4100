import Link from "next/link";
import { Tabs } from "@/components/tabs";
import { Label, Message, quietButtonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireSemester } from "@/server/auth/viewer";
import { isDriveReady } from "@/server/services/google-connections";
import { registrationState } from "@/server/services/semesters";

export default async function SemesterLayout({ children, params }: LayoutProps<"/admin/s/[semester]">) {
  const { semester: address } = await params;
  const { semester } = await requireSemester(address);
  const registration = registrationState(semester, await isDriveReady());
  // An older, longer address still works. The tabs stay with the one that is open.
  const base = `/admin/s/${address}`;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-2">
          <span className="sr-only">Semester: </span>
          <span className="text-lg font-bold">{semester.name}</span>
          {semester.archivedAt ? <Label tone="error">Locked</Label> : <Label tone={registration.open ? "success" : "neutral"}>{registration.label}</Label>}
        </p>
        <Link href="/admin" className={quietButtonClass}>
          All semesters
        </Link>
      </div>
      <Tabs
        label="Semester"
        tabs={[
          { label: "Dashboard", href: base, exact: true },
          { label: "Teams", href: `${base}/teams` },
          { label: "Students", href: `${base}/students` },
          { label: "Companies", href: `${base}/companies` },
          { label: "Emails", href: `${base}/emails` },
        ]}
      />
      {semester.archivedAt && <Message tone="info">This semester is locked. You can read and search it, but nothing can be changed.</Message>}
      {semester.registrationPausedAt && !semester.archivedAt && (
        <Message tone="warning">
          Registration was paused on {formatDateTime(semester.registrationPausedAt)}, because more than {semester.registrationsPerHour} teams
          registered within an hour. Check that the teams are real. Then an admin can resume it in the semester settings.
        </Message>
      )}
      <div>{children}</div>
    </div>
  );
}
