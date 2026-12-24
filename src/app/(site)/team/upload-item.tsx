"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { FileField } from "@/components/file-field";
import { ActionForm, FormError } from "@/components/form";
import { StatusMark } from "@/components/status-mark";
import { buttonClass, linkClass, Message, quietButtonClass } from "@/components/ui";
import { BROKEN, uploadFile, UploadProgress } from "@/components/upload";
import { formatDateTime } from "@/lib/dates";
import { formatSize } from "@/lib/files";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { TEAM_FILES, type TeamFileKind } from "@/lib/team-files";
import { cancelFile, finishFile, removeFile, startFile } from "./actions";

type Saved = { id: string; name: string; size: number; at: Date };

export function UploadItem({ number, kind, files }: { number: number; kind: TeamFileKind; files: Saved[] }) {
  const { title, hint, rule, accept, max, megabytes } = TEAM_FILES[kind];
  const router = useRouter();
  const stop = useRef<AbortController>(null);
  const [progress, setProgress] = useState<{ percent: number; text: string } | null>(null);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState("");
  const free = max - files.length;
  const hasSome = files.length > 0;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (progress) return;
    const form = event.currentTarget;
    const chosen = new FormData(form).getAll("file").filter((file) => file instanceof File);
    setError(undefined);
    setSaved("");
    stop.current = new AbortController();
    let arrived = 0;
    let problem: string | undefined;
    // One after the other, so that a slow connection finishes at least some of them.
    for (const [index, file] of chosen.entries()) {
      const text = chosen.length > 1 ? `Photo ${index + 1} of ${chosen.length}` : "";
      setProgress({ percent: 0, text });
      const ready = kind === "photo" ? await shrinkPhoto(file) : file;
      const actions = { start: startFile.bind(null, kind), finish: finishFile, cancel: cancelFile };
      const result = await uploadFile(ready, actions, (percent) => setProgress({ percent, text }), stop.current.signal).catch(() => ({ error: BROKEN }));
      if ("error" in result) {
        problem = result.error;
        break;
      }
      arrived++;
    }
    setProgress(null);
    setError(problem);
    if (arrived > 0) {
      setSaved(arrived === 1 ? "The file was saved." : `${arrived} files were saved.`);
      form.reset();
      router.refresh();
    }
  }

  return (
    <li className="space-y-3 py-5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">
            {number}. {title}
          </h3>
          <p className="text-muted">{hint}</p>
        </div>
        <StatusMark done={hasSome} text={hasSome ? "Done" : "Missing"} />
      </div>
      {hasSome && (
        <ul className="space-y-2">
          {files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center justify-between gap-x-3 rounded-lg bg-green-tint px-3 py-1.5">
              <span className="min-w-0">
                <a href={`/api/files/${file.id}`} target="_blank" rel="noopener" className={`${linkClass} break-all`}>
                  {file.name}
                </a>
                <span className="block text-xs text-muted">
                  {formatSize(file.size)}, {formatDateTime(file.at)}
                </span>
              </span>
              <ActionForm action={removeFile.bind(null, file.id)} submit="Remove" label={`Remove ${file.name}`} busy="Removing…" confirm={`Remove ${file.name}?`} look="quiet" />
            </li>
          ))}
        </ul>
      )}
      {free > 0 || max === 1 ? (
        <form method="post" onSubmit={send} className="space-y-3">
          <FileField
            label={max > 1 ? (hasSome ? `Add photos (${free} more)` : "Photos") : hasSome ? "Another file replaces this one" : title}
            name="file"
            accept={accept}
            hint={rule}
            maxMegabytes={megabytes}
            maxFiles={max > 1 ? free : 1}
          />
          {progress && <UploadProgress {...progress} />}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={progress !== null} className={`${hasSome ? quietButtonClass : buttonClass} disabled:opacity-70`}>
              {progress ? "Uploading…" : "Upload"}
              <span className="sr-only">&nbsp;{title}</span>
            </button>
            {progress && progress.percent < 100 && (
              <button type="button" className={quietButtonClass} onClick={() => stop.current?.abort()}>
                Cancel
              </button>
            )}
          </div>
        </form>
      ) : (
        <p className="text-xs text-muted">You have {max} photos. Remove one to add another.</p>
      )}
      <FormError message={error} />
      <div role="status" className="empty:hidden">{saved && <Message tone="success">{saved}</Message>}</div>
    </li>
  );
}
