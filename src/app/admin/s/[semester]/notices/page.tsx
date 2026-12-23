import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Notices" };

export default async function NoticesPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Notices">Share news and sample files with team leaders.</PageHeading>
      <EmptyState title="No notices yet">Your notices will be listed here.</EmptyState>
    </>
  );
}
