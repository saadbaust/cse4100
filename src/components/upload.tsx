"use client";

import { typeOf } from "@/lib/files";
import type { FormState } from "@/lib/form-state";

export type UploadActions = {
  start: (file: { name: string; type: string; size: number }) => Promise<{ fileId: string; uploadUrl: string } | { error: string }>;
  finish: (fileId: string) => Promise<FormState>;
  cancel: (fileId: string) => Promise<FormState>;
};

export const BROKEN = "The upload was interrupted. Check your internet connection and press the button again.";

/** Sends the file straight to Google Drive, so that large files don't pass through our server. */
function send(file: File, address: string, onProgress: (percent: number) => void, signal: AbortSignal) {
  return new Promise<"sent" | "stopped" | "full">((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", address);
    request.setRequestHeader("Content-Type", typeOf(file));
    request.upload.onprogress = ({ loaded, total }) => onProgress(Math.round((loaded / total) * 100));
    // When the answer is lost, the file may still have arrived. The server looks in Drive to be sure.
    request.onerror = () => resolve("sent");
    request.onabort = () => resolve("stopped");
    request.onload = () => resolve(request.responseText.includes("storageQuotaExceeded") ? "full" : "sent");
    signal.addEventListener("abort", () => request.abort());
    request.send(file);
  });
}

export async function uploadFile(
  file: File,
  { start, finish, cancel }: UploadActions,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<{ fileId: string } | { error: string }> {
  const started = await start({ name: file.name, type: typeOf(file), size: file.size });
  if ("error" in started) return started;
  const { fileId, uploadUrl } = started;
  const result = signal.aborted ? "stopped" : await send(file, uploadUrl, onProgress, signal);
  if (result === "sent") {
    const { error } = await finish(fileId);
    return error ? { error } : { fileId };
  }
  await cancel(fileId);
  return { error: result === "full" ? "Google Drive is full. Please tell your course teacher." : "The upload was cancelled." };
}

export function UploadProgress({ percent, text, download }: { percent: number; text?: string; download?: boolean }) {
  return (
    <div className="space-y-1.5">
      <p className="flex justify-between text-xs font-medium">
        <span>
          {download ? "Downloading…" : percent < 100 ? "Uploading…" : "Checking the file…"} {text}
        </span>
        <span className="text-muted tabular-nums">{percent}%</span>
      </p>
      <div role="progressbar" aria-label={download ? "Download progress" : "Upload progress"} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full bg-green transition-[width] duration-300 ${percent < 100 ? "" : "motion-safe:animate-pulse"}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
