import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { buttonClass, Card, EmptyState, linkClass, PageHeading, quietButtonClass, TableBox } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";
import { countStudents, listStudents } from "@/server/services/students";
import { add } from "./actions";
import { StudentFields } from "./student-fields";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage({ params, searchParams }: PageProps<"/admin/s/[semester]/students">) {
  const { semester } = await requireSemester((await params).semester);
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const [students, total] = await Promise.all([listStudents(semester.id, search), countStudents(semester.id)]);
  const base = `/admin/s/${semester.id}/students`;
  const canEdit = !semester.archivedAt;

  return (
    <div className="space-y-5">
      <PageHeading title="Students">
        {total === 1 ? "1 student" : `${total} students`} in this semester. Only they can be added to a team.
      </PageHeading>

      {canEdit && (
        <>
          <Link href={`${base}/upload`} className={buttonClass}>
            Upload a list
          </Link>
          <Card className="py-3">
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-green underline underline-offset-2">Add one student by hand</summary>
              <div className="py-3">
                <ActionForm action={add.bind(null, semester.id)} submit="Add student" clearAfterSaving>
                  <StudentFields />
                </ActionForm>
              </div>
            </details>
          </Card>
        </>
      )}

      {total === 0 ? (
        <EmptyState title="No students yet">Upload an Excel or CSV file, or add students one by one.</EmptyState>
      ) : (
        <>
          <form className="flex items-end gap-3" role="search">
            <div className="grow">
              <Field label="Search by ID or name" name="q" type="search" defaultValue={search} maxLength={100} />
            </div>
            <button type="submit" className={quietButtonClass}>
              Search
            </button>
          </form>
          {students.length === 0 ? (
            <EmptyState title="No student found">Check the spelling, or search for a part of the ID.</EmptyState>
          ) : (
            <div className="space-y-2">
              {canEdit && <p className="text-xs text-muted">Press a student ID to edit or remove the student.</p>}
              <TableBox label="Student list">
              <thead>
                <tr>
                  <th scope="col">Student ID</th>
                  <th scope="col">Name</th>
                  <th scope="col">Section</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id}>
                    <td className="whitespace-nowrap">
                      {canEdit ? (
                        <Link href={`${base}/${student.id}`} className={linkClass}>
                          <span className="sr-only">Edit&nbsp;</span>
                          {student.studentId}
                        </Link>
                      ) : (
                        student.studentId
                      )}
                    </td>
                    <td className="min-w-40">{student.name}</td>
                    <td>{student.section}</td>
                  </tr>
                ))}
              </tbody>
              </TableBox>
            </div>
          )}
        </>
      )}
    </div>
  );
}
