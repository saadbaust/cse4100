import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { findStudent } from "@/server/services/students";
import { remove, update } from "../actions";
import { StudentFields } from "../student-fields";

export const metadata: Metadata = { title: "Edit student" };

export default async function StudentPage({ params }: PageProps<"/admin/s/[semester]/students/[student]">) {
  const address = await params;
  const { semester } = await requireSemester(address.semester);
  const student = await findStudent(semester.id, address.student);
  if (!student || semester.archivedAt) notFound();
  return (
    <div className="space-y-5">
      <PageHeading title="Edit student" />
      <Card>
        <ActionForm action={update.bind(null, semester.id, student.id)} submit="Save student">
          <StudentFields values={student} />
        </ActionForm>
      </Card>
      <ActionForm
        action={remove.bind(null, semester.id, student.id)}
        submit="Remove this student"
        busy="Removing…"
        confirm={`Remove ${student.studentId}, ${student.name}, from this semester?`}
        look="danger"
      />
      <Link href={`${semesterPath(semester)}/students`} className={linkClass}>
        Back to the student list
      </Link>
    </div>
  );
}
