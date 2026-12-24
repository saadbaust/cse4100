import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/ui";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { StudentUpload } from "./student-upload";

export const metadata: Metadata = { title: "Upload students" };

export default async function UploadPage({ params }: PageProps<"/admin/s/[semester]/students/upload">) {
  const { semester } = await requireSemester((await params).semester);
  if (semester.archivedAt) notFound();
  return (
    <>
      <PageHeading title="Upload students">
        Choose an Excel (.xlsx) or CSV file, such as the university&apos;s student list. Only the student ID, name and section are saved. Other columns, such as phone numbers, are ignored. Nothing is saved until you press Save at the end.
      </PageHeading>
      <StudentUpload semesterId={semester.id} path={semesterPath(semester)} />
    </>
  );
}
