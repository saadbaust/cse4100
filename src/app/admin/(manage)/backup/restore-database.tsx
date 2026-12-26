"use client";

import { gzipSync } from "fflate";
import { type FormEvent, useState } from "react";
import { FileField } from "@/components/file-field";
import { FormError } from "@/components/form";
import { buttonClass, Message } from "@/components/ui";
import { readZip } from "@/lib/read-zip";
import { restore } from "./actions";

const MAX_BYTES = 4_200_000;

async function send(zip: File): Promise<string | undefined> {
  const entry = (await readZip(zip)).find(({ path }) => path.split("/").pop() === "database.json");
  if (!entry) return "This is not the zip of the database. Choose the one from “Download the database”.";
  const packed = gzipSync(new Uint8Array(await (await entry.open()).arrayBuffer()), { level: 9 });
  if (packed.length > MAX_BYTES) return "This database is too large for this page. The text in the zip explains another way.";
  const form = new FormData();
  form.set("copy", new File([new Uint8Array(packed)], "copy.gz"));
  return (await restore(form)).error;
}

/** Only for an app without semesters. */
export function RestoreDatabase() {
  const [state, setState] = useState<"ready" | "busy" | "done">("ready");
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("zip");
    if (!(file instanceof File) || state !== "ready") return;
    if (!window.confirm("Fill this app with the backup? The people and settings that you entered here are replaced.")) return;
    setState("busy");
    setError(undefined);
    const problem = await send(file).catch((reason: unknown) => (reason instanceof Error ? reason.message : "The restore stopped. Nothing was changed."));
    setError(problem);
    setState(problem ? "ready" : "done");
  }

  if (state === "done") {
    return (
      <div role="status" className="space-y-3">
        <Message tone="success">The database is back. Sign in again, then come back to this page for the files.</Message>
        {/* A full page load, because this browser is signed in as a person of the new app who does not exist any more. */}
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
    <form onSubmit={(event) => void submit(event)} className="space-y-3">
      <FileField label="Zip file from “Download the database”" name="zip" accept=".zip" maxMegabytes={100} />
      <FormError message={error} />
      <button type="submit" disabled={state === "busy"} className={`${buttonClass} disabled:opacity-70`}>
        {state === "busy" ? "Restoring…" : "Restore the database"}
      </button>
    </form>
  );
}
