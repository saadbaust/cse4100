import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, FileField } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { GoogleValueFields } from "@/app/(site)/setup/forms";
import { GoogleGuide } from "@/app/(site)/setup/google-guide";
import { currentOrigin } from "@/server/auth/origin";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { getHead } from "@/server/services/forms";
import { getAppIdentity } from "@/server/services/settings";
import { saveDetails, saveGoogle, saveHeadInfo, savePicture } from "./actions";

export const metadata: Metadata = { title: "App settings" };

const pictures = [
  { kind: "logo", title: "Logo", hint: "Shown at the top of every page. PNG or JPG, smaller than 4 MB." },
  { kind: "banner", title: "Banner", hint: "Shown whole on the home page. PNG or JPG, smaller than 4 MB." },
] as const;

export default async function AppSettingsPage() {
  await requireSuperAdmin();
  const [app, head, origin] = await Promise.all([getAppIdentity(), getHead(), currentOrigin()]);
  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="App settings">These settings are used in all semesters.</PageHeading>

      <Card>
        <h2 className="mb-3 text-lg font-semibold">App details</h2>
        <ActionForm action={saveDetails} submit="Save details">
          <Field label="App title" name="title" defaultValue={app.title} required maxLength={80} />
          <Field label="Department name" name="department" defaultValue={app.department ?? ""} hint="Shown under the title on every page." maxLength={120} />
        </ActionForm>
      </Card>

      <div id="head">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Head of the department</h2>
          <ActionForm action={saveHeadInfo} submit="Save Head">
            <Field label="Name of the Head" name="name" defaultValue={head.name ?? ""} hint="Printed on the application letters of all semesters." maxLength={120} />
            <Field label="Designation of the Head" name="title" defaultValue={head.title ?? ""} maxLength={120} />
          </ActionForm>
        </Card>
      </div>

      {pictures.map(({ kind, title, hint }) => (
        <Card key={kind} className="space-y-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- served from the database */}
          <img src={app[kind].url} alt={`Current ${kind}`} width={app[kind].width} height={app[kind].height} className="h-auto max-h-40 w-auto max-w-full rounded border border-line" />
          <ActionForm action={savePicture.bind(null, kind)} submit={`Save ${kind}`} busy="Uploading…" clearAfterSaving quiet>
            <FileField label={`New ${kind}`} name="picture" accept="image/png,image/jpeg,image/webp" hint={hint} maxMegabytes={4} />
          </ActionForm>
        </Card>
      ))}

      <Card className="space-y-2">
        <h2 className="text-lg font-semibold">Google Drive</h2>
        <p className="text-muted">Keeps ID card photos, documents and reports.</p>
        <Link href="/admin/settings/drive" className={linkClass}>
          Connect or test Google Drive
        </Link>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Google login</h2>
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-green underline underline-offset-2">
            Change the Google values
          </summary>
          <div className="mt-3 space-y-6">
            <p className="text-muted">
              You need this only if the web address or the Client Secret changes. Google checks the new values before they
              replace the old ones.
            </p>
            <GoogleGuide origin={origin} />
            <ActionForm action={saveGoogle} submit="Test and save" busy="Asking Google…" clearAfterSaving>
              <GoogleValueFields />
            </ActionForm>
          </div>
        </details>
      </Card>
    </div>
  );
}
