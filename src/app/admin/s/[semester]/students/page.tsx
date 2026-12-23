import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Students" };

export default function StudentsPage() {
  return (
    <>
      <PageHeading title="Students">Upload and edit the student list for this semester.</PageHeading>
      <EmptyState title="No students yet">Upload a student list to start.</EmptyState>
    </>
  );
}
