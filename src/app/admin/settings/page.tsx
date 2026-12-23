import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireSuperAdmin } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "App settings" };

export default async function AppSettingsPage() {
  await requireSuperAdmin();
  return (
    <>
      <PageHeading title="App settings">App details, people, semesters and Google accounts.</PageHeading>
      <EmptyState title="Nothing to set yet">App settings are added with the setup steps.</EmptyState>
    </>
  );
}
