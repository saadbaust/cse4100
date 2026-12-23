import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Semesters" };

export default function SemestersPage() {
  return (
    <>
      <PageHeading title="Semesters">Choose a semester to manage.</PageHeading>
      <EmptyState title="No semesters yet">The first semester is created during setup.</EmptyState>
    </>
  );
}
