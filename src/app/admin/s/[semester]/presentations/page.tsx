import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Presentations" };

export default async function PresentationsPage({ params }: PageProps<"/admin/s/[semester]/presentations">) {
  await requireSemester((await params).semester);
  return (
    <>
      <PageHeading title="Presentations">Set the date, time and room for each team.</PageHeading>
      <EmptyState title="Not built yet">Approved teams will be scheduled here later.</EmptyState>
    </>
  );
}
