import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/form";
import { Card, EmptyState, linkClass, Message, PageHeading } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { requireAdmin } from "@/server/auth/viewer";
import { backupFolderName, listLastBackups } from "@/server/services/backup";
import { isDriveReady } from "@/server/services/google-connections";
import { listSemesters } from "@/server/services/semesters";
import { backUp } from "./actions";

export const metadata: Metadata = { title: "Backup" };

export default async function BackupPage() {
  const viewer = await requireAdmin();
  const [semesters, last, driveReady, folder] = await Promise.all([listSemesters(viewer), listLastBackups(), isDriveReady(), backupFolderName()]);
  return (
    <div className="space-y-5">
      <PageHeading title="Backup">
        Saves one Excel file in the Google Drive folder “{folder}”. Nothing is backed up by itself, so press the button after
        important changes.
      </PageHeading>
      {!driveReady && (
        <Message tone="warning">
          Google Drive is not connected.{" "}
          <Link href="/admin/settings/drive" className={linkClass}>
            Connect Google Drive
          </Link>
        </Message>
      )}
      {semesters.length === 0 && <EmptyState title="No semesters yet">There is nothing to back up.</EmptyState>}
      <ul className="grid gap-5 md:grid-cols-2">
        {semesters.map((semester) => {
          const backup = last.get(semester.id);
          return (
            <li key={semester.id}>
              <Card className="space-y-3">
                <h2 className="text-base font-semibold wrap-anywhere">{semester.name}</h2>
                <p className="wrap-anywhere text-muted">
                  {backup ? `Last backup: ${formatDateTime(backup.at)}` : "No backup yet"}
                </p>
                {driveReady && <ActionForm action={backUp.bind(null, semester.id)} submit="Back up now" busy="Saving in Google Drive…" />}
              </Card>
            </li>
          );
        })}
      </ul>
      <p className="max-w-3xl text-xs text-muted">
        The file holds the students, groups, companies, steps, notes and history. It also holds phone numbers, so share it with care. The ID card
        photos and printed forms are not in it.
      </p>
    </div>
  );
}
