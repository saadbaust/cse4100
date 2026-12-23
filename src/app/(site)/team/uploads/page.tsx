import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Upload photos and documents" };

export default function UploadsPage() {
  return (
    <>
      <PageHeading title="Upload photos and documents">Add certificates, signed forms, photos and the report.</PageHeading>
      <EmptyState title="Nothing to upload yet">Uploads open after your training starts.</EmptyState>
    </>
  );
}
