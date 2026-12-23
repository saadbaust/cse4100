import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Companies">Companies are shared by all semesters.</PageHeading>
      <EmptyState title="No companies yet">Companies are added when teams register.</EmptyState>
    </>
  );
}
