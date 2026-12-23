"use client";

import { useRef, useState } from "react";
import { FileField, FormError } from "@/components/form";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import { FILE_TYPES } from "@/lib/files";
import type { FormState } from "@/lib/form-state";

type Props = {
  label: string;
  submit: string;
  start: (file: { name: string; type: string; size: number }) => Promise<{ fileId: string; uploadUrl: string } | { error: string }>;
  finish: (fileId: string) => Promise<FormState>;
  cancel: (fileId: string) => Promise<FormState>;
};

const BROKEN = "The upload was interrupted. Check your internet connection and press the button again.";

/** Sends the file straight to Google Drive, so that large files don't pass through our server. */
function send(file: File, address: string, onProgress: (percent: number) => void, signal: AbortSignal) {
  return new Promise<"sent" | "stopped" | "full">((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", address);
    request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = ({ loaded, total }) => onProgress(Math.round((loaded / total) * 100));
    // When the answer is lost, the file may still have arrived. The server looks in Drive to be sure.
    request.onerror = () => resolve("sent");
    request.onabort = () => resolve("stopped");
    request.onload = () => resolve(request.responseText.includes("storageQuotaExceeded") ? "full" : "sent");
    signal.addEventListener("abort", () => request.abort());
    request.send(file);
  });
}

export function UploadForm({ label, submit, start, finish, cancel }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const stop = useRef<AbortController>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState<FormState>({});

  async function upload(file: File): Promise<FormState> {
    const started = await start({ name: file.name, type: file.type, size: file.size });
    if ("error" in started) return { error: started.error };
    const controller = new AbortController();
    stop.current = controller;
    const result = await send(file, started.uploadUrl, setPercent, controller.signal);
    stop.current = null;
    if (result === "sent") return finish(started.fileId);
    await cancel(started.fileId);
    return { error: result === "full" ? "Google Drive is full. Please tell your course teacher." : "The upload was cancelled." };
  }

  return (
    <form
      ref={form}
      method="post"
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const file = new FormData(event.currentTarget).get("file");
        if (!(file instanceof File) || percent !== null) return;
        setMessage({});
        setPercent(0);
        const result = await upload(file).catch(() => ({ error: BROKEN }));
        setPercent(null);
        setMessage(result);
        if ("saved" in result && result.saved) form.current?.reset();
      }}
    >
      <FileField label={label} name="file" accept={Object.keys(FILE_TYPES).join(",")} hint="PDF, JPG or PNG, up to 10 MB." maxMegabytes={10} />
      {percent !== null && (
        <div>
          <progress value={percent} max={100} aria-label="Upload progress" className="h-3 w-full accent-green" />
          <p className="text-sm text-muted">{percent < 100 ? `${percent}% sent` : "Checking the file…"}</p>
        </div>
      )}
      <FormError message={message.error} />
      <div role="status">{message.saved && <Message tone="success">The file was uploaded and checked.</Message>}</div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={percent !== null} className={`${buttonClass} disabled:opacity-70`}>
          {percent === null ? submit : "Uploading…"}
        </button>
        {percent !== null && percent < 100 && (
          <button type="button" className={quietButtonClass} onClick={() => stop.current?.abort()}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
