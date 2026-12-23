import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage({ params }: PageProps<"/admin/s/[semester]/teams">) {
  await requireSemester((await params).semester);
  return (
    <>
      <PageHeading title="Teams">Approve teams and follow their progress.</PageHeading>
      <EmptyState title="No teams yet">Teams will appear here when leaders register.</EmptyState>
    </>
  );
}
