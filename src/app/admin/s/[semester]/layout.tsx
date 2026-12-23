import { Label, Message } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireSemester } from "@/server/auth/viewer";

export default async function SemesterLayout({ children, params }: LayoutProps<"/admin/s/[semester]">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  return (
    <>
      <p className="mb-4">
        <span className="sr-only">Semester: </span>
        <Label tone="success">{semester.name}</Label>
      </p>
      {semester.archivedAt && (
        <div className="mb-5">
          <Message tone="info">This semester is archived. You can read and search it, but nothing can be changed.</Message>
        </div>
      )}
      {semester.registrationPausedAt && !semester.archivedAt && (
        <div className="mb-5">
          <Message tone="warning">
            Registration was paused on {formatDateTime(semester.registrationPausedAt)}, because more than{" "}
            {semester.registrationsPerHour} teams registered within an hour. Check that the teams are real.{" "}
            {viewer.isSuperAdmin ? "Then resume it in the semester settings." : "Then ask a super admin to resume it."}
          </Message>
        </div>
      )}
      {children}
    </>
  );
}
