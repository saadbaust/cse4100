import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/form";
import { buttonClass, Card, EmptyState, linkClass, Message, PageHeading } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { formatSize } from "@/lib/files";
import { requireAdmin } from "@/server/auth/viewer";
import { backupFolderName, listLastBackups } from "@/server/services/backup";
import { getExportState } from "@/server/services/export";
import { isDriveReady } from "@/server/services/google-connections";
import { listSemesters } from "@/server/services/semesters";
import { backUp } from "./actions";
import { AllFiles } from "./all-files";
import { RestoreDatabase } from "./restore-database";
import { RestoreFiles } from "./restore-files";

export const metadata: Metadata = { title: "Backup" };

export default async function BackupPage() {
  const viewer = await requireAdmin();
  const [semesters, last, driveReady, folder, state] = await Promise.all([
    listSemesters(viewer), listLastBackups(), isDriveReady(), backupFolderName(), viewer.isSuperAdmin ? getExportState() : null]);
  const when = (at: Date | null) => (at ? `Last download: ${formatDateTime(at)}` : "Not downloaded yet");
  return (
    <div className="space-y-5">
      <PageHeading title="Backup">Nothing is backed up by itself, so make a copy after important changes.</PageHeading>

      {state && (
        <section aria-labelledby="move" className="space-y-3">
          <div>
            <h2 id="move" className="text-lg font-semibold">
              Download everything
            </h2>
            <p className="max-w-3xl text-muted">
              For moving the app to another hosting. The code is on GitHub. Download both parts on the same day, and keep them in a private place: they
              have the names, phone numbers and ID cards of real people.
            </p>
          </div>
          <div className="grid items-start gap-5 md:grid-cols-2">
            <Card className="space-y-3">
              <h3 className="text-base font-semibold">1. Database</h3>
              <p className="text-muted">All semesters, students, teams, companies, settings and the history, with the logo and the banner. A text inside explains how to use it.</p>
              <p className="text-xs text-muted">{when(state.databaseAt)}</p>
              <a href="/api/export/database" className={buttonClass}>
                Download the database
              </a>
            </Card>
            <Card className="space-y-3">
              <h3 className="text-base font-semibold">2. All files</h3>
              <p className="text-muted">
                Group photos, signed markings, presentations and ID cards from Google Drive:{" "}
                {state.files === 0 ? "there are none yet." : `${state.files === 1 ? "1 file" : `${state.files} files`}, ${formatSize(state.bytes)}.`} Use a computer, not a phone.
              </p>
              <p className="text-xs text-muted">{when(state.filesAt)}</p>
              {state.files > 0 && driveReady && <AllFiles />}
            </Card>
          </div>
        </section>
      )}

      {state && (
        <section aria-labelledby="restore" className="space-y-3">
          <div>
            <h2 id="restore" className="text-lg font-semibold">
              Restore
            </h2>
            <p className="max-w-3xl text-muted">For a move to another hosting, or to go back to an earlier state: first the database, then the files.</p>
          </div>
          <div className="grid items-start gap-5 md:grid-cols-2">
            <Card className="space-y-3">
              <h3 className="text-base font-semibold">1. Database</h3>
              <p className="text-muted">The app goes back to the moment of the backup. You see a warning before anything is changed.</p>
              <RestoreDatabase current={state.current} />
            </Card>
            <Card className="space-y-3">
              <h3 className="text-base font-semibold">2. Files</h3>
              <p className="text-muted">The app looks for each file in the connected Google Drive, and puts back only the missing ones.</p>
              {state.files > 0 && driveReady ? (
                <RestoreFiles />
              ) : (
                <p className="text-muted">{state.files > 0 ? "First connect Google Drive." : semesters.length === 0 ? "First restore the database." : "The teams have no files yet."}</p>
              )}
            </Card>
          </div>
        </section>
      )}

      <div>
        <h2 className="text-lg font-semibold">Excel file of a semester</h2>
        <p className="max-w-3xl text-muted">For reading. It is saved in the Google Drive folder “{folder}”.</p>
      </div>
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
                <h3 className="text-base font-semibold wrap-anywhere">{semester.name}</h3>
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
        The Excel file holds the students, groups, companies, steps, notes and history. It also holds phone numbers, so share it with care. The ID card
        photos and printed forms are not in it.
      </p>
    </div>
  );
}
