import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SelectField } from "@/components/form";
import { buttonClass, Card, EmptyState, PageHeading, quietButtonClass } from "@/components/ui";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { countStudents, listWithTeams, STUDENT_FILTERS } from "@/server/services/students";
import { listGroups } from "@/server/services/teams";
import { add } from "./actions";
import { StudentFields } from "./student-fields";
import { StudentTable } from "./student-table";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage({ params, searchParams }: PageProps<"/admin/s/[semester]/students">) {
  const { semester } = await requireSemester((await params).semester);
  const { q, ...query } = await searchParams;
  const show = STUDENT_FILTERS.find((name) => name === query.show) ?? "all";
  const sort = query.sort === "group" ? "group" : "id";
  const search = typeof q === "string" ? q.trim() : "";
  const [students, total, groups] = await Promise.all([
    listWithTeams(semester.id, { search, show, byGroup: sort === "group" }), countStudents(semester.id), listGroups(semester.id)]);
  const base = `${semesterPath(semester)}/students`;
  const canEdit = !semester.archivedAt;

  return (
    <div className="space-y-5">
      <PageHeading title="Students">
        {total === 1 ? "1 student" : `${total} students`} in this semester. Each group has its own colour.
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
          <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,24rem)_auto_auto_auto] sm:justify-start" role="search">
            <Field label="Search by ID, name or company" name="q" type="search" defaultValue={search} maxLength={100} />
            <SelectField
              label="Show"
              name="show"
              defaultValue={show}
              options={STUDENT_FILTERS.map((value) => ({ value, label: { all: "All students", "in-team": "In a group", without: "Without a group" }[value] }))}
            />
            <SelectField label="Sort by" name="sort" defaultValue={sort} options={[{ value: "id", label: "Student ID" }, { value: "group", label: "Group" }]} />
            <button type="submit" className={quietButtonClass}>
              Show
            </button>
          </form>
          {students.length === 0 ? (
            <EmptyState title="No student found">Check the spelling, or choose “All students”.</EmptyState>
          ) : (
            <>
              {canEdit && <p className="text-xs text-muted">Choose another group, “No group” or “+ New group” in the column “Group” and press Save. The first student of a new group leads it.</p>}
              <StudentTable students={students} groups={groups} semesterId={semester.id} path={semesterPath(semester)} canEdit={canEdit} />
            </>
          )}
        </>
      )}
    </div>
  );
}
