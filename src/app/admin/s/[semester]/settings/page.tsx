import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Semester settings" };

export default async function SemesterSettingsPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Semester settings">Dates, code, templates and files for this semester.</PageHeading>
      <EmptyState title="Nothing to set yet">Settings are added with the first semester.</EmptyState>
    </>
  );
}
