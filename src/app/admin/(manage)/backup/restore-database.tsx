"use client";

import { gzipSync, strFromU8 } from "fflate";
import { type FormEvent, useEffect, useState } from "react";
import { FileField } from "@/components/file-field";
import { FormError } from "@/components/form";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { readZip } from "@/lib/read-zip";
import { saveFile } from "@/lib/save-file";
import { restore } from "./actions";

const MAX_BYTES = 4_200_000;
const SECONDS = 10;
const STOPPED = "The restore stopped. Nothing was changed.";

export type Counts = { semesters: number; students: number; teams: number };
type Backup = { madeAt: Date; counts: Counts; packed: Uint8Array };

async function open(zip: File): Promise<Backup> {
  const entry = (await readZip(zip)).find(({ path }) => path.split("/").pop() === "database.json");
  if (!entry) throw new Error("This is not the zip of the database. Choose the one from “Download the database”.");
  const data = new Uint8Array(await (await entry.open()).arrayBuffer());
  const packed = gzipSync(data, { level: 9 });
  if (packed.length > MAX_BYTES) throw new Error("This database is too large for this page. The text in the zip explains another way.");
  // Only for the warning. The server checks the content itself.
  const { madeAt, tables } = JSON.parse(strFromU8(data)) as { madeAt: string; tables: Record<string, { rows: unknown[] } | undefined> };
  const count = (table: string) => tables[table]?.rows.length ?? 0;
  return { madeAt: new Date(madeAt), counts: { semesters: count("semesters"), students: count("students"), teams: count("teams") }, packed };
}

/** What is in the app now is saved on this computer first. Without this copy, nothing is replaced. */
async function saveCurrent() {
  const response = await fetch("/api/export/database", { cache: "no-store" });
  if (!response.ok) throw new Error("The copy of the current database could not be made, so nothing was changed. Try again.");
  const name = decodeURIComponent(/filename\*=UTF-8''(.+)$/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "Database.zip");
  saveFile(name.replace(/-Database-(?=[\d-]+\.zip$)/, "-Before-Restore-"), await response.blob());
}

const describe = ({ semesters, students, teams }: Counts) =>
  `${semesters === 1 ? "1 semester" : `${semesters} semesters`}, ${students === 1 ? "1 student" : `${students} students`}, ${teams === 1 ? "1 team" : `${teams} teams`}`;

function Warning({ backup, current, busy, onConfirm, onCancel }: { backup: Backup; current: Counts; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const [left, setLeft] = useState(SECONDS);
  useEffect(() => {
    if (left === 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <div role="alertdialog" aria-labelledby="restore-warning" className="space-y-3 rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
      <h4 id="restore-warning" className="text-base font-bold">
        Everything in this app will be replaced!
      </h4>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">In the app now</dt>
        <dd>{describe(current)}</dd>
        <dt className="font-semibold">In this backup</dt>
        <dd>
          {describe(backup.counts)}, made on {formatDateTime(backup.madeAt)}
        </dd>
      </dl>
      <p>
        The app goes back to that moment. Every registration, approval and change after it is lost, also in locked semesters. Everyone is signed out, you too.
        {current.semesters > 0 && " The current database is first downloaded to this computer, so keep that file."}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={left > 0 || busy}
          onClick={onConfirm}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md bg-red-700 px-3 font-medium text-white shadow-sm hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-red-900/70 sm:min-h-8.5"
        >
          {busy ? "Restoring…" : left > 0 ? `Wait ${left} seconds` : "Yes, replace everything"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={quietButtonClass}>
          Cancel
        </button>
      </div>
      <p role="status" className="sr-only">
        {left === 0 && "You can confirm now."}
      </p>
    </div>
  );
}

export function RestoreDatabase({ current }: { current: Counts }) {
  const [backup, setBackup] = useState<Backup>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();

  async function choose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("zip");
    if (!(file instanceof File)) return;
    setError(undefined);
    try {
      setBackup(await open(file));
    } catch (reason) {
      setError(reason instanceof SyntaxError || !(reason instanceof Error) ? "This zip file is damaged. Download it again." : reason.message);
    }
  }

  async function confirm() {
    if (!backup || busy) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("copy", new File([new Uint8Array(backup.packed)], "copy.gz"));
      // Without "replaces", the server refuses when somebody has made a semester since this page was opened.
      if (current.semesters > 0) {
        await saveCurrent();
        form.set("replaces", "yes");
      }
      const result = await restore(form);
      setError(result.error);
      setDone(!result.error);
    } catch (reason) {
      setError(reason instanceof Error && reason.message.includes("nothing was changed") ? reason.message : STOPPED);
    }
    setBusy(false);
    setBackup(undefined);
  }

  if (done) {
    return (
      <div role="status" className="space-y-3">
        <Message tone="success">The database is back, and everyone is signed out. Sign in again, then come back to this page for the files.</Message>
        {/* A full page load, because this browser is signed out now. */}
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- see above
            window.location.assign("/");
          }}
        >
          Sign in again
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <form onSubmit={(event) => void choose(event)} className="space-y-3" hidden={backup !== undefined}>
        <FileField label="Zip file from “Download the database”" name="zip" accept=".zip" maxMegabytes={100} />
        <button type="submit" className={buttonClass}>
          Restore the database
        </button>
      </form>
      {backup && <Warning backup={backup} current={current} busy={busy} onConfirm={() => void confirm()} onCancel={() => setBackup(undefined)} />}
      <FormError message={error} />
    </div>
  );
}
