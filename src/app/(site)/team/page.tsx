import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireUser } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Your team" };

export default async function TeamPage() {
  await requireUser();
  return (
    <>
      <PageHeading title="Your team">See what to do now and what comes next.</PageHeading>
      <EmptyState title="No team yet">Your steps will appear here after you register.</EmptyState>
    </>
  );
}
