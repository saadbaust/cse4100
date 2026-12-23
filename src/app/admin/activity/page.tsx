import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Activity log" };

export default function ActivityPage() {
  return (
    <>
      <PageHeading title="Activity log">Who did what, and when.</PageHeading>
      <EmptyState title="No activity yet">Actions by admins and leaders will be listed here.</EmptyState>
    </>
  );
}
