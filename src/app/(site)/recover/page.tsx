import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, PageHeading } from "@/components/ui";
import { getSetupState } from "@/server/services/setup";
import { RecoverForm } from "./form";

export const metadata: Metadata = { title: "Repair Google login" };

export default async function RecoverPage() {
  const { google, hasRecoveryCode } = await getSetupState();
  if (google !== "unreadable" || !hasRecoveryCode) notFound();
  return (
    <Card className="mx-auto max-w-xl">
      <PageHeading title="Repair Google login">
        The database password changed, so the saved Google values can&apos;t be read. The super admin can enter them again.
        Copy the Client ID from Google Cloud, under Google Auth Platform, Clients. If the old secret is hidden, add a new
        one there.
      </PageHeading>
      <RecoverForm />
    </Card>
  );
}
