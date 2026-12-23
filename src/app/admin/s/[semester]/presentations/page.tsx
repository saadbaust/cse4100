import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Presentations" };

export default async function PresentationsPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Presentations">Set the date, time and room for each team.</PageHeading>
      <EmptyState title="No presentations yet">Approved teams can be scheduled here.</EmptyState>
    </>
  );
}
