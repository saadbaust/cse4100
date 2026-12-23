"use client";

import { useRef, useState } from "react";
import { FileField } from "@/components/file-field";
import { FormError } from "@/components/form";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import { BROKEN, uploadFile, type UploadActions, UploadProgress } from "@/components/upload";
import { FILE_TYPES } from "@/lib/files";
import type { FormState } from "@/lib/form-state";

type Props = UploadActions & { label: string; submit: string };

export function UploadForm({ label, submit, start, finish, cancel }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const stop = useRef<AbortController>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState<FormState>({});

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
        stop.current = new AbortController();
        const result = await uploadFile(file, { start, finish, cancel }, setPercent, stop.current.signal).catch(() => ({ error: BROKEN }));
        setPercent(null);
        if ("error" in result) return setMessage({ error: result.error });
        setMessage({ saved: "The file was uploaded and checked." });
        form.current?.reset();
      }}
    >
      <FileField label={label} name="file" accept={Object.keys(FILE_TYPES).join(",")} hint="PDF, JPG or PNG, up to 10 MB." maxMegabytes={10} />
      {percent !== null && (
        <UploadProgress percent={percent} />
      )}
      <FormError message={message.error} />
      <div role="status">{message.saved && <Message tone="success">{message.saved}</Message>}</div>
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
