import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/form";
import { Card, Label, linkClass, Message, PageHeading } from "@/components/ui";
import { UploadForm } from "@/components/upload-form";
import { formatDateTime } from "@/lib/dates";
import { formatSize } from "@/lib/files";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { listTestFiles } from "@/server/services/files";
import { getDriveConnection } from "@/server/services/google-connections";
import { cancelTestUpload, connect, finishTestUpload, removeTestFile, startTestUpload, testConnection } from "./actions";

export const metadata: Metadata = { title: "Google Drive" };

const results: Record<string, { tone: "success" | "error"; text: string }> = {
  connected: { tone: "success", text: "Google Drive is connected. Now run the two tests below." },
  cancelled: { tone: "error", text: "Nothing was connected, because the permission was not given on Google's page." },
  expired: { tone: "error", text: "The connection took too long, or it was started in another browser. Press Connect again." },
  "not-ticked": { tone: "error", text: "The box for Google Drive was not ticked on Google's page. Press Connect again and tick it." },
  failed: { tone: "error", text: "Google did not finish the connection. Wait a minute and press Connect again." },
};

export default async function DrivePage({ searchParams }: PageProps<"/admin/settings/drive">) {
  await requireSuperAdmin();
  const [drive, testFiles, { result }] = await Promise.all([getDriveConnection(), listTestFiles(), searchParams]);
  const message = typeof result === "string" ? results[result] : undefined;

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="Google Drive">Files are kept in the Drive of one Google account. They are never public.</PageHeading>
      {message && <Message tone={message.tone}>{message.text}</Message>}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">1. Connect</h2>
          {drive.state === "ready" && <Label tone="success">Connected</Label>}
          {drive.state === "broken" && <Label tone="warning">Connect again</Label>}
          {drive.state === "missing" && <Label tone="neutral">Not connected</Label>}
        </div>
        {drive.state !== "missing" && (
          <p>
            <strong className="break-all">{drive.email}</strong>
            <span className="block text-muted">Since {formatDateTime(drive.connectedAt)}</span>
          </p>
        )}
        {drive.state === "broken" && (
          <Message tone="warning">
            Google no longer accepts the saved permission. Saved files are safe. Connect the same account again.
          </Message>
        )}
        <p className="text-muted">
          The app can see and change only the files it makes itself. It can&apos;t see anything else in this Drive.
          {drive.state !== "missing" && " If you connect another account, older files stay in the old one and can't be opened here."}
        </p>
        <ActionForm
          action={connect}
          submit={drive.state === "missing" ? "Connect Google Drive" : "Connect again"}
          busy="Opening Google…"
          quiet={drive.state === "ready"}
        />
      </Card>

      {drive.state === "ready" && (
        <>
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">2. Test the connection</h2>
            <p className="text-muted">Creates an empty file in Drive and deletes it again.</p>
            <ActionForm action={testConnection} submit="Test the connection" busy="Testing…" quiet />
          </Card>

          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">3. Test an upload</h2>
            <p className="text-muted">
              Makes the folder of the newest semester and sends one file from your browser to its “_Pending” folder.
            </p>
            <UploadForm label="Test file" submit="Upload" start={startTestUpload} finish={finishTestUpload} cancel={cancelTestUpload} />
            {testFiles.length > 0 && (
              <ul className="divide-y divide-line">
                {testFiles.map((file) => (
                  <li key={file.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <a href={`/api/files/${file.id}`} target="_blank" rel="noopener" className={`${linkClass} break-all`}>
                        {file.name}
                      </a>
                      <span className="block text-sm text-muted">
                        {formatSize(file.size)}, {formatDateTime(file.checkedAt!)}
                      </span>
                    </span>
                    <ActionForm action={removeTestFile.bind(null, file.id)} submit="Delete" busy="Deleting…" quiet />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <Link href="/admin/settings" className={linkClass}>
        Back to App settings
      </Link>
    </div>
  );
}
