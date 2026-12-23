import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireUser } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Upload photos and documents" };

export default async function UploadsPage() {
  await requireUser();
  return (
    <>
      <PageHeading title="Upload photos and documents">Add certificates, signed forms, photos and the report.</PageHeading>
      <EmptyState title="Nothing to upload yet">Uploads open after your training starts.</EmptyState>
    </>
  );
}
