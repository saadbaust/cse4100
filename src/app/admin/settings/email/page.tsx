import type { Metadata } from "next";
import Link from "next/link";
import { ConnectionCard, ConnectionResult } from "@/components/connection";
import { ActionForm } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { getConnection } from "@/server/services/google-connections";
import { connect, sendTest } from "./actions";

export const metadata: Metadata = { title: "Email account" };

export default async function EmailAccountPage({ searchParams }: PageProps<"/admin/settings/email">) {
  const viewer = await requireSuperAdmin();
  const [account, { result }] = await Promise.all([getConnection("email"), searchParams]);
  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="Email account">Companies and team leaders get their emails from this Google account.</PageHeading>
      <ConnectionResult result={result} name="The email account" box="sending email" />

      <ConnectionCard
        connection={account}
        connect={connect}
        submit="Connect the email account"
        broken="Google no longer accepts the saved permission. Connect the same account again."
      >
        <p className="text-muted">
          The app can only send. It can&apos;t read any email. Replies from companies arrive in the normal inbox of this account.
        </p>
        <details>
          <summary className={`${linkClass} cursor-pointer`}>Google shows a warning. What should I do?</summary>
          <p className="pt-2 text-muted">
            Google shows “Google hasn&apos;t verified this app”, because this is your own private app. Open the advanced options
            on that page and continue to the app. Then tick the box for sending email. If Google says that the
            administrator has blocked the app, use another Google account.
          </p>
        </details>
      </ConnectionCard>

      {account.state === "ready" && (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">2. Test it</h2>
          <p className="text-muted">
            Sends a short email to you: <strong className="break-all">{viewer.email}</strong>
          </p>
          <ActionForm action={sendTest} submit="Send me a test email" busy="Sending…" />
        </Card>
      )}

      <Link href="/admin/settings" className={linkClass}>
        Back to App settings
      </Link>
    </div>
  );
}
