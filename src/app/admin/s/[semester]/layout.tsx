import { Label, Message } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";

export default async function SemesterLayout({ children, params }: LayoutProps<"/admin/s/[semester]">) {
  const { semester } = await requireSemester((await params).semester);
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
      {children}
    </>
  );
}
