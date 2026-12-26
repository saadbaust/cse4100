"use client";

import { type FormEvent, useRef, useState } from "react";
import { FileField } from "@/components/file-field";
import { FormError } from "@/components/form";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import { uploadFile, UploadProgress } from "@/components/upload";
import { readZip, type ZipEntry } from "@/lib/read-zip";
import type { ZipItem } from "@/lib/zip-files";
import { expectedFiles, finishFile, startFile } from "./actions";

type Result = { there: number; restored: number; failed: { name: string; reason: string }[] };
const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Unknown");

/** Finds each file by the list that is in every zip. */
async function readAll(zips: File[]) {
  const found = new Map<string, { entry: ZipEntry; mimeType: string }>();
  for (const zip of zips) {
    const entries = await readZip(zip);
    const list = entries.find(({ path }) => path.split("/").pop() === "files.json");
    if (!list) throw new Error(`“${zip.name}” is not a zip from “Download all files”.`);
    const { files } = JSON.parse(await (await list.open()).text()) as { files: ZipItem[] };
    // The whole folder may have been packed again inside another folder.
    const root = list.path.slice(0, -"files.json".length);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    for (const { id, path, mimeType } of files) {
      const entry = byPath.get(root + path);
      if (entry) found.set(id, { entry, mimeType });
    }
  }
  return found;
}

/** Puts back what is not in the connected Google Drive. It can be started again at any time. */
export function RestoreFiles() {
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState<string>();
  const stop = useRef<AbortController>(null);
  const isBusy = progress !== undefined;

  async function restoreOne(id: string, name: string, zipped: { entry: ZipEntry; mimeType: string } | undefined, signal: AbortSignal) {
    const started = await startFile(id);
    if ("error" in started) throw new Error(started.error);
    if (started.there) return "there" as const;
    if (!zipped) throw new Error("It is not in the Google Drive and not in the zip files.");
    const file = new File([await zipped.entry.open()], name, { type: zipped.mimeType });
    const actions = {
      start: async () => ({ fileId: started.driveId, uploadUrl: started.uploadUrl }),
      finish: (newId: string) => finishFile(id, newId),
      cancel: async () => ({}),
    };
    const sent = await uploadFile(file, actions, () => undefined, signal);
    if ("error" in sent) throw new Error(sent.error);
    return "restored" as const;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    const zips = new FormData(event.currentTarget).getAll("zips").filter((value) => value instanceof File);
    const { signal } = (stop.current = new AbortController());
    setError(undefined);
    setResult(undefined);
    setProgress({ done: 0, total: 0 });
    try {
      const found = await readAll(zips);
      const expected = await expectedFiles();
      const count: Result = { there: 0, restored: 0, failed: [] };
      for (const [index, { id, name }] of expected.entries()) {
        if (signal.aborted) break;
        setProgress({ done: index, total: expected.length });
        try {
          count[await restoreOne(id, name, found.get(id), signal)]++;
        } catch (reason) {
          if (!signal.aborted) count.failed.push({ name, reason: messageOf(reason) });
        }
      }
      setResult(count);
      if (signal.aborted) setError("Stopped. Start again to continue. Files that are back already are not sent twice.");
    } catch (reason) {
      setError(messageOf(reason));
    }
    setProgress(undefined);
  }

  const files = (count: number) => (count === 1 ? "1 file" : `${count} files`);
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3">
      <FileField label="All zip files from “Download all files”" name="zips" accept=".zip" maxMegabytes={1000} maxFiles={50} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={isBusy} className={`${buttonClass} disabled:opacity-70`}>
          {isBusy ? "Restoring…" : "Restore the files"}
        </button>
        {isBusy && (
          <button type="button" className={quietButtonClass} onClick={() => stop.current?.abort()}>
            Stop
          </button>
        )}
      </div>
      {progress && progress.total > 0 && (
        <div className="space-y-1">
          <UploadProgress percent={Math.round((progress.done / progress.total) * 100)} />
          <p className="text-xs text-muted">
            {progress.done} of {files(progress.total)}. Keep this page open.
          </p>
        </div>
      )}
      <div role="status" className="empty:hidden">
        {result && (
          <Message tone={result.failed.length > 0 ? "warning" : "success"}>
            {files(result.restored)} put back. {files(result.there)} already in the Google Drive.
            {result.failed.length > 0 && (
              <>
                {" "}
                <strong>Not restored:</strong>
                <ul className="list-disc pl-5 wrap-anywhere">
                  {result.failed.map(({ name, reason }, index) => (
                    <li key={index}>
                      {name}: {reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Message>
        )}
      </div>
      <FormError message={error} />
    </form>
  );
}
