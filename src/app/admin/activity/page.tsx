import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Activity log" };

export default async function ActivityPage() {
  await requireStaff();
  return (
    <>
      <PageHeading title="Activity log">Who did what, and when.</PageHeading>
      <EmptyState title="Not built yet">Actions are already being recorded. This page will list them later.</EmptyState>
    </>
  );
}
