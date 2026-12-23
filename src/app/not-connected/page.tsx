import type { Metadata } from "next";
import { Card, PageHeading } from "@/components/ui";
import { databaseState } from "@/lib/environment";

export const metadata: Metadata = { title: "Database not connected" };

export default function NotConnectedPage() {
  if (databaseState(process.env) === "preview") {
    return (
      <Card className="mx-auto max-w-2xl">
        <PageHeading title="This is a preview copy">
          Preview copies never touch the real data, and sign-in does not work here. Please use the main website address.
        </PageHeading>
      </Card>
    );
  }
  return (
    <Card className="mx-auto max-w-2xl">
      <PageHeading title="Connect the database">
        The app is running, but it has no database yet. This takes about five minutes in Vercel.
      </PageHeading>
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          Open <strong>vercel.com</strong> and choose this project.
        </li>
        <li>
          Open the <strong>Storage</strong> tab.
        </li>
        <li>
          Create a <strong>Neon</strong> database and connect it to this project. Vercel adds the address for you.
        </li>
        <li>
          Open the <strong>Deployments</strong> tab, open the menu of the newest deployment, and choose{" "}
          <strong>Redeploy</strong>.
        </li>
        <li>When it is finished, open this page again.</li>
      </ol>
    </Card>
  );
}
