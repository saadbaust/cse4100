import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage({ params }: PageProps<"/admin/s/[semester]/companies">) {
  await requireSemester((await params).semester);
  return (
    <>
      <PageHeading title="Companies">Companies are shared by all semesters.</PageHeading>
      <EmptyState title="Not built yet">Verified companies are already saved, and leaders can choose them. This page will list them later.</EmptyState>
    </>
  );
}
