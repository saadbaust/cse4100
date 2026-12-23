import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Companies" };

export default function CompaniesPage() {
  return (
    <>
      <PageHeading title="Companies">Companies are shared by all semesters.</PageHeading>
      <EmptyState title="No companies yet">Companies are added when teams register.</EmptyState>
    </>
  );
}
