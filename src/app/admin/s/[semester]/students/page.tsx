import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Students">Upload and edit the student list for this semester.</PageHeading>
      <EmptyState title="No students yet">Upload a student list to start.</EmptyState>
    </>
  );
}
