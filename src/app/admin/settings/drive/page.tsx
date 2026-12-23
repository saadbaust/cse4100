import type { Metadata } from "next";
import Link from "next/link";
import { ConnectionCard, ConnectionResult } from "@/components/connection";
import { ActionForm } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { UploadForm } from "@/components/upload-form";
import { formatDateTime } from "@/lib/dates";
import { formatSize } from "@/lib/files";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { listTestFiles } from "@/server/services/files";
import { getConnection } from "@/server/services/google-connections";
import { cancelTestUpload, connect, finishTestUpload, removeTestFile, startTestUpload, testConnection } from "./actions";

export const metadata: Metadata = { title: "Google Drive" };

export default async function DrivePage({ searchParams }: PageProps<"/admin/settings/drive">) {
  await requireSuperAdmin();
  const [drive, testFiles, { result }] = await Promise.all([getConnection("drive"), listTestFiles(), searchParams]);

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="Google Drive">Files are kept in the Drive of one Google account. They are never public.</PageHeading>
      <ConnectionResult result={result} name="Google Drive" box="Google Drive" />

      <ConnectionCard
        connection={drive}
        connect={connect}
        submit="Connect Google Drive"
        broken="Google no longer accepts the saved permission. Saved files are safe. Connect the same account again."
      >
        <p className="text-muted">
          The app can see and change only the files it makes itself. It can&apos;t see anything else in this Drive.
          {drive.state !== "missing" && " If you connect another account, older files stay in the old one and can't be opened here."}
        </p>
      </ConnectionCard>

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
