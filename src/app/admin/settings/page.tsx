import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "App settings" };

export default function AppSettingsPage() {
  return (
    <>
      <PageHeading title="App settings">App details, people, semesters and Google accounts.</PageHeading>
      <EmptyState title="Nothing to set yet">App settings are added with the setup steps.</EmptyState>
    </>
  );
}
