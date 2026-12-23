import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Presentations" };

export default function PresentationsPage() {
  return (
    <>
      <PageHeading title="Presentations">Set the date, time and room for each team.</PageHeading>
      <EmptyState title="No presentations yet">Approved teams can be scheduled here.</EmptyState>
    </>
  );
}
