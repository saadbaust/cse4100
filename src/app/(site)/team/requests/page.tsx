import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireUser } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Ask for a change" };

export default async function RequestsPage() {
  await requireUser();
  return (
    <>
      <PageHeading title="Ask for a change">Changes to members or company need approval.</PageHeading>
      <EmptyState title="No requests yet">You can ask for a change after your team is approved.</EmptyState>
    </>
  );
}
