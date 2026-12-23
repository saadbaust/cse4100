import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Ask for a change" };

export default function RequestsPage() {
  return (
    <>
      <PageHeading title="Ask for a change">Changes to members or company need approval.</PageHeading>
      <EmptyState title="No requests yet">You can ask for a change after your team is approved.</EmptyState>
    </>
  );
}
