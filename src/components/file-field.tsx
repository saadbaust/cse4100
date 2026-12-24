"use client";

import { type ChangeEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { labelClass } from "@/components/form";
import { formatSize } from "@/lib/files";

type Props = { label: string; name: string; accept: string; hint?: ReactNode; maxMegabytes: number; maxFiles?: number };
type Chosen = { name: string; size: number; preview: string | null };

/** "image/png" or ".xlsx". A phone sometimes gives no type at all. Then the server decides. */
function isAccepted(file: File, accept: string) {
  return accept.split(",").some((kind) => (kind.startsWith(".") ? file.name.toLowerCase().endsWith(kind) : !file.type || file.type === kind));
}

/** "a PDF, JPG or PNG file" */
function describeKinds(accept: string) {
  const kinds = accept.split(",").map((kind) => kind.replace(/^\.|^.*\//, "").replace("jpeg", "jpg").toUpperCase());
  const last = kinds.pop();
  return kinds.length > 0 ? `${kinds.join(", ")} or ${last}` : last;
}

/** The real file field lies invisibly over the box, so that tapping, dropping a file and the keyboard all work without extra code. */
export function FileField({ label, name, accept, hint, maxMegabytes, maxFiles = 1 }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [problem, setProblem] = useState("");

  function show(files: File[], text: string) {
    const [first] = files;
    setProblem(text);
    if (!first) return setChosen(null);
    setChosen({
      name: files.length > 1 ? `${files.length} files` : first.name,
      size: files.reduce((sum, file) => sum + file.size, 0),
      preview: !text && first.type.startsWith("image/") ? URL.createObjectURL(first) : null,
    });
  }

  // Emptying the form also empties the box.
  useEffect(() => {
    const form = input.current?.form;
    const empty = () => {
      input.current?.setCustomValidity("");
      show([], "");
    };
    form?.addEventListener("reset", empty);
    return () => form?.removeEventListener("reset", empty);
  }, []);

  useEffect(() => {
    const preview = chosen?.preview;
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [chosen]);

  function change({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    const files = [...(currentTarget.files ?? [])];
    let text = "";
    if (files.length > maxFiles) text = `Please choose at most ${maxFiles} files.`;
    else if (files.some((file) => !isAccepted(file, accept))) text = `Please choose a ${describeKinds(accept)} file.`;
    else if (files.some((file) => file.size > maxMegabytes * 1_000_000)) text = `The file must be smaller than ${maxMegabytes} MB.`;
    currentTarget.setCustomValidity(text);
    show(files, text);
  }

  const look = problem
    ? "border-error bg-error-light"
    : chosen
      ? "border-green-line bg-green-tint"
      : "border-dashed border-field bg-page peer-hover:border-green peer-hover:bg-green-tint";
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative mt-1">
        <input
          ref={input}
          id={id}
          type="file"
          name={name}
          accept={accept}
          multiple={maxFiles > 1}
          required
          onChange={change}
          aria-describedby={[hint && `${id}-hint`, `${id}-file`].filter(Boolean).join(" ")}
          className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
        />
        <div
          className={`flex min-h-18 items-center gap-3 rounded-xl border-2 px-4 py-3 transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-green ${look}`}
        >
          {chosen?.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a file on this device
            <img src={chosen.preview} alt="" className="size-12 shrink-0 rounded-lg border border-line bg-white object-cover" />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green-light text-green-dark">
              <Icon chosen={chosen !== null} />
            </span>
          )}
          <span id={`${id}-file`} className="min-w-0 flex-1">
            <span className="line-clamp-2 font-medium break-all">{chosen?.name ?? (maxFiles > 1 ? "Choose files" : "Choose a file")}</span>
            <span className="block text-xs text-muted">
              {chosen ? formatSize(chosen.size) : <span className="max-sm:hidden">{maxFiles > 1 ? "or drop them here" : "or drop it here"}</span>}
            </span>
          </span>
          <span aria-hidden="true" className="shrink-0 rounded-md border border-field bg-white px-3 py-1.5 text-xs font-medium shadow-xs">
            {chosen ? "Change" : "Browse"}
          </span>
        </div>
      </div>
      <p role="alert" className="mt-1 text-xs font-medium text-error empty:hidden">
        {problem}
      </p>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function Icon({ chosen }: { chosen: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
      {chosen ? (
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />
      ) : (
        <path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      )}
    </svg>
  );
}
