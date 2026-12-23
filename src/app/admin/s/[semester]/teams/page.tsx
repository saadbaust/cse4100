import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Teams">Approve teams and follow their progress.</PageHeading>
      <EmptyState title="No teams yet">Teams will appear here when leaders register.</EmptyState>
    </>
  );
}
