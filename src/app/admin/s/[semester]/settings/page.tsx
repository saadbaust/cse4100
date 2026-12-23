import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Semester settings" };

export default function SemesterSettingsPage() {
  return (
    <>
      <PageHeading title="Semester settings">Dates, code, templates and files for this semester.</PageHeading>
      <EmptyState title="Nothing to set yet">Settings are added with the first semester.</EmptyState>
    </>
  );
}
