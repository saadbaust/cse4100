"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import { UploadProgress } from "@/components/upload";
import { formatSize } from "@/lib/files";
import { type ZipItem, type ZipResult, zipFiles } from "@/lib/zip-files";

const TRIES = 3;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A connection that breaks can look like the end of the file, so the size is compared. */
async function load(item: ZipItem, signal: AbortSignal) {
  for (let turn = 1; ; turn++) {
    try {
      const response = await fetch(`/api/files/${item.id}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 503 ? await response.text() : "The file was not found.");
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.length !== item.size) throw new Error("The file did not arrive completely.");
      return data;
    } catch (error) {
      if (signal.aborted || turn === TRIES) throw error;
      await wait(turn * 1000);
    }
  }
}

function save(name: string, zip: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(zip);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

type Progress = { done: number; total: number; bytes: number; all: number };

/** The browser collects the files, because a server on the free plan may work for only a minute. */
export function AllFiles() {
  const [progress, setProgress] = useState<Progress>();
  const [result, setResult] = useState<ZipResult>();
  const [error, setError] = useState<string>();
  const stop = useRef<AbortController>(null);
  const isBusy = progress !== undefined;

  useEffect(() => {
    if (!isBusy) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isBusy]);
  useEffect(() => () => stop.current?.abort(), []);

  async function start() {
    const { signal } = (stop.current = new AbortController());
    setError(undefined);
    setResult(undefined);
    setProgress({ done: 0, total: 0, bytes: 0, all: 0 });
    try {
      const response = await fetch("/api/export/files", { signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      const { name, files } = (await response.json()) as { name: string; files: ZipItem[] };
      const all = files.reduce((sum, { size }) => sum + size, 0);
      const onProgress = (done: number, bytes: number) => setProgress({ done, total: files.length, bytes, all });
      onProgress(0, 0);
      setResult(await zipFiles({ name, items: files, load: (item) => load(item, signal), save, onProgress }));
    } catch {
      if (!signal.aborted) setError("The download stopped. Check your connection and start again.");
    }
    setProgress(undefined);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <button type="button" className={`${buttonClass} disabled:opacity-70`} disabled={isBusy} onClick={() => void start()}>
          {isBusy ? "Collecting the files…" : "Download all files"}
        </button>
        {isBusy && (
          <button type="button" className={quietButtonClass} onClick={() => stop.current?.abort()}>
            Cancel
          </button>
        )}
      </div>
      {progress && progress.total > 0 && (
        <div className="space-y-1">
          <UploadProgress percent={Math.round((progress.done / progress.total) * 100)} download />
          <p className="text-xs text-muted">
            {progress.done} of {progress.total} files, {formatSize(progress.bytes)} of {formatSize(progress.all)}. Keep this page open.
          </p>
        </div>
      )}
      <div role="status" className="space-y-3 empty:hidden">
        {result && (
          <Message tone={result.failed.length > 0 ? "warning" : "success"}>
            {result.saved === 1 ? "1 file was saved" : `${result.saved} files were saved`}
            {result.parts > 1 ? ` in ${result.parts} zip files. Check that your browser has downloaded all of them.` : " in one zip file."}
            {result.failed.length > 0 && (
              <>
                {" "}
                <strong>Not saved:</strong>
                <ul className="list-disc pl-5 wrap-anywhere">
                  {result.failed.map(({ path, reason }) => (
                    <li key={path}>
                      {path}: {reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Message>
        )}
      </div>
      <div role="alert" className="empty:hidden">
        {error && <Message tone="error">{error}</Message>}
      </div>
    </div>
  );
}
