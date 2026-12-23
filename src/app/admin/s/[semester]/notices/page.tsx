import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Notices" };

export default async function NoticesPage({ params }: PageProps<"/admin/s/[semester]/notices">) {
  await requireSemester((await params).semester);
  return (
    <>
      <PageHeading title="Notices">Share news and sample files with team leaders.</PageHeading>
      <EmptyState title="Not built yet">You will write notices for team leaders here later.</EmptyState>
    </>
  );
}
