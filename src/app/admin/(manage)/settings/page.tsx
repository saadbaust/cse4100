import type { Metadata } from "next";
import { FileField } from "@/components/file-field";
import { ActionForm, Field } from "@/components/form";
import { Card, PageHeading } from "@/components/ui";
import { GoogleValueFields } from "@/app/(site)/setup/forms";
import { GoogleGuide } from "@/app/(site)/setup/google-guide";
import { currentOrigin } from "@/server/auth/origin";
import { requireAdmin } from "@/server/auth/viewer";
import { getHead } from "@/server/services/forms";
import { getAppIdentity } from "@/server/services/settings";
import { saveDetails, saveGoogle, saveHeadInfo, savePicture } from "./actions";

export const metadata: Metadata = { title: "App details" };

const pictures = [
  { kind: "logo", title: "Logo", hint: "Shown at the top of every page. PNG or JPG, smaller than 4 MB." },
  { kind: "banner", title: "Banner", hint: "Shown on the home page, cut to a wide shape around its middle. PNG or JPG, smaller than 4 MB." },
] as const;

export default async function AppSettingsPage() {
  await requireAdmin();
  const [app, head, origin] = await Promise.all([getAppIdentity(), getHead(), currentOrigin()]);
  return (
    <div className="space-y-5">
      <PageHeading title="App details">Used in all semesters.</PageHeading>

      <div className="grid items-start gap-5 md:grid-cols-2">
      <Card>
        <h2 className="mb-3 text-base font-semibold">App details</h2>
        <ActionForm action={saveDetails} submit="Save details">
          <Field label="App title" name="title" defaultValue={app.title} required maxLength={80} />
          <Field label="Department name" name="department" defaultValue={app.department ?? ""} hint="Shown under the title on every page." maxLength={120} />
        </ActionForm>
      </Card>

      <div id="head">
        <Card>
          <h2 className="mb-3 text-base font-semibold">Head of the department</h2>
          <ActionForm action={saveHeadInfo} submit="Save Head">
            <Field label="Name of the Head" name="name" defaultValue={head.name ?? ""} hint="Printed on the application letters of all semesters." maxLength={120} />
            <Field label="Designation of the Head" name="title" defaultValue={head.title ?? ""} maxLength={120} />
          </ActionForm>
        </Card>
      </div>

      {pictures.map(({ kind, title, hint }) => (
        <Card key={kind} className="space-y-4">
          <h2 className="text-base font-semibold">{title}</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- served from the database */}
          <img src={app[kind].url} alt={`Current ${kind}`} width={app[kind].width} height={app[kind].height} className="h-auto max-h-40 w-auto max-w-full rounded border border-line" />
          <ActionForm action={savePicture.bind(null, kind)} submit={`Save ${kind}`} busy="Uploading…" clearAfterSaving look="quiet">
            <FileField label={`New ${kind}`} name="picture" accept="image/png,image/jpeg,image/webp" hint={hint} maxMegabytes={4} />
          </ActionForm>
        </Card>
      ))}
      </div>

      <Card>
        <h2 className="text-base font-semibold">Google login</h2>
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
