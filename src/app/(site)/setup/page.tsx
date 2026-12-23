import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GoogleSignInButton } from "@/components/account-buttons";
import { Card, Label, linkClass, Message, PageHeading } from "@/components/ui";
import { currentOrigin } from "@/server/auth/origin";
import { readSetupCookie } from "@/server/auth/setup-cookie";
import { getViewer } from "@/server/auth/viewer";
import { isDriveReady, isEmailReady } from "@/server/services/google-connections";
import { listSemesters } from "@/server/services/semesters";
import { checkDatabase } from "@/server/services/settings";
import { getSetupState, isSetupBrowser } from "@/server/services/setup";
import { FinishSteps, GoogleValuesForm, ResumeForm } from "./forms";
import { GoogleGuide } from "./google-guide";

export const metadata: Metadata = { title: "Setup" };

const databaseProblems = {
  unreachable: "The database did not answer. Wait a minute and reload this page.",
  "not-prepared": "The database is connected, but its tables are not ready. Redeploy the app in Vercel.",
};

const statuses = {
  done: <Label tone="success">Done</Label>,
  now: <Label tone="info">Do this now</Label>,
  waiting: <Label tone="neutral">Waiting</Label>,
  later: <Label tone="neutral">Later, in Settings</Label>,
  problem: <Label tone="warning">Problem</Label>,
};

function Step({ number, title, status, children }: { number: number; title: string; status: keyof typeof statuses; children?: ReactNode }) {
  return (
    <li>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">
            {number}. {title}
          </h2>
          {statuses[status]}
        </div>
        {children && <div className="mt-3 space-y-4">{children}</div>}
      </Card>
    </li>
  );
}

export default async function SetupPage() {
  const database = await checkDatabase();
  if (!database.ok) {
    return (
      <SetupFrame>
        <Step number={1} title="Database" status="problem">
          <p className="text-muted">{databaseProblems[database.reason]}</p>
        </Step>
      </SetupFrame>
    );
  }

  const [setup, viewer] = await Promise.all([getSetupState(), getViewer()]);
  if (setup.completed) notFound();
  if (setup.hasSuperAdmin && !viewer?.isSuperAdmin) {
    if (viewer) notFound();
    return (
      <Card className="mx-auto max-w-lg text-center">
        <PageHeading title="Setup is locked">Only the super admin can continue. Please sign in.</PageHeading>
        <GoogleSignInButton />
      </Card>
    );
  }

  const hasSemester = viewer ? (await listSemesters(viewer)).length > 0 : false;
  const [driveReady, emailReady] = await Promise.all([isDriveReady(), isEmailReady()]);
  const googleReady = setup.google === "ready";
  const isOwner = setup.hasSuperAdmin || (googleReady && (await isSetupBrowser(await readSetupCookie())));

  return (
    <SetupFrame>
      <Step number={1} title="Database" status="done">
        <p className="text-muted">The database is connected and its tables are ready.</p>
      </Step>

      <Step number={2} title="Google login" status={googleReady ? "done" : "now"}>
        {!googleReady && (
          <>
            {setup.google === "unreadable" && (
              <Message tone="warning">
                The database password changed, so the saved Google values can&apos;t be read. Please enter them again.
              </Message>
            )}
            <GoogleGuide origin={await currentOrigin()} />
            <h3 className="font-semibold">F. Paste the two values here</h3>
            <GoogleValuesForm />
          </>
        )}
        {googleReady && !isOwner && <ResumeForm />}
        {googleReady && isOwner && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-green underline underline-offset-2">
              Show the guide or change the values
            </summary>
            <div className="mt-3 space-y-6">
              <GoogleGuide origin={await currentOrigin()} />
              <GoogleValuesForm />
            </div>
          </details>
        )}
      </Step>

      <Step number={3} title="Super admin" status={setup.hasSuperAdmin ? "done" : isOwner ? "now" : "waiting"}>
        {viewer?.isSuperAdmin ? (
          <p className="text-muted">
            You are the super admin: <strong className="break-all text-ink">{viewer.email}</strong>
          </p>
        ) : (
          <p className="text-muted">The Google account that signs in here becomes the super admin.</p>
        )}
        {isOwner && !setup.hasSuperAdmin && <GoogleSignInButton />}
      </Step>

      <Step number={4} title="Google Drive" status={driveReady ? "done" : "later"}>
        {viewer?.isSuperAdmin && (
          <Link href="/admin/settings/drive" className={linkClass}>
            Connect and test Google Drive
          </Link>
        )}
      </Step>
      <Step number={5} title="Company email" status={emailReady ? "done" : "later"}>
        {viewer?.isSuperAdmin && (
          <Link href="/admin/settings/email" className={linkClass}>
            Connect and test the email account
          </Link>
        )}
      </Step>
      <Step number={6} title="App details and first semester" status={hasSemester ? "done" : "later"}>
        {viewer?.isSuperAdmin && (
          <>
            <p className="text-muted">You can do this now or after setup. Come back to this page to finish.</p>
            <div className="flex flex-wrap gap-x-6">
              <Link href="/admin/settings" className={linkClass}>
                App details and pictures
              </Link>
              <Link href="/admin/semesters/new" className={linkClass}>
                Create a semester
              </Link>
            </div>
          </>
        )}
      </Step>

      {setup.hasSuperAdmin && (
        <li>
          <Card className="space-y-4">
            <h2 className="font-semibold">Finish</h2>
            <p className="text-muted">
              The recovery code lets you repair the Google login if the database password ever changes. After you finish,
              this setup page closes permanently.
            </p>
            <FinishSteps />
          </Card>
        </li>
      )}
    </SetupFrame>
  );
}

function SetupFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeading title="Setup">Your progress is saved after each step, so you can leave and come back.</PageHeading>
      <ol className="space-y-4">{children}</ol>
    </div>
  );
}
