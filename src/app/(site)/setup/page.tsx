import type { Metadata } from "next";
import { Card, Label, PageHeading } from "@/components/ui";
import { checkDatabase } from "@/server/services/settings";

export const metadata: Metadata = { title: "Setup" };

const laterSteps = ["Google login", "Super admin", "Google Drive", "Company email", "App details and first semester"];

const problems = {
  unreachable: "The database did not answer. Wait a minute and reload this page.",
  "not-prepared": "The database is connected, but its tables are not ready. Redeploy the app in Vercel.",
};

export default async function SetupPage() {
  const database = await checkDatabase();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeading title="Setup">Step 1 checks itself. The other steps are added in the next phases.</PageHeading>
      <Card>
        <ol className="divide-y divide-line">
          <li className="pb-4">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">1. Database</span>
              {database.ok ? <Label tone="success">Working</Label> : <Label tone="warning">Problem</Label>}
            </div>
            <p className="mt-1 text-muted">
              {database.ok ? "The database is connected and its tables are ready." : problems[database.reason]}
            </p>
          </li>
          {laterSteps.map((step, index) => (
            <li key={step} className="flex items-center justify-between gap-3 py-4 last:pb-0">
              <span className="font-medium">
                {index + 2}. {step}
              </span>
              <Label tone="neutral">Not built yet</Label>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
