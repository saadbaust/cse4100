import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireUser } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Register your team" };

export default async function RegisterPage() {
  await requireUser();
  return (
    <>
      <PageHeading title="Register your team">Only the team leader fills in this form.</PageHeading>
      <EmptyState title="Registration is closed">The form will open here when a semester starts.</EmptyState>
    </>
  );
}
