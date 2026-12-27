"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CopyButton } from "@/components/copy-button";
import { ActionForm } from "@/components/form";
import { sheetButton } from "@/components/sheet";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import { gmailAddress, isTooLong, mailtoAddress } from "@/lib/company-email";
import type { FormState } from "@/lib/form-state";

type Props = {
  from: string;
  email: { group: string; to: string; subject: string; body: string };
  /** Records that the email was sent. Left out when it is already recorded, or when nothing can be changed. */
  markSent?: () => Promise<FormState>;
  look?: "main" | "quiet";
  /** For one email for several groups. */
  button?: string;
  /** A small button for a list. */
  inRow?: boolean;
};

/** Shows the finished email first. Gmail then opens with a draft, and only the teacher can send it. */
export function EmailDialog({ from, email, markSent, look = "main", button, inRow }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  // A list has one of these for every group, so the email is drawn only when it is wanted.
  const [wanted, setWanted] = useState(false);
  const title = useId();
  const { group, to, subject, body } = email;
  const long = isTooLong(from, to, email);
  // The text of a long email is pasted, because the address would be cut off.
  const draft = { subject, body: long ? "" : body };
  return (
    <>
      <button
        type="button"
        className={inRow ? sheetButton : look === "main" ? buttonClass : quietButtonClass}
        onClick={() => {
          flushSync(() => {
            setOpened(false);
            setWanted(true);
          });
          dialog.current?.showModal();
        }}
      >
        {button ?? (
          <>
            {look === "main" ? "Send email" : "Send again"}
            <span className="sr-only">&nbsp;for {group}</span>
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="m-auto max-h-[92dvh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-line bg-white p-4 text-left font-normal whitespace-normal text-ink shadow-xl backdrop:bg-ink/50 sm:p-6"
      >
        {wanted && (
          <div className="space-y-4">
            <h2 id={title} className="text-lg font-bold">
              Email for {group}
            </h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 wrap-anywhere">
              <dt className="text-muted">From</dt>
              <dd className="font-medium">{from}</dd>
              <dt className="text-muted">To</dt>
              <dd className="font-medium">{to}</dd>
              <dt className="text-muted">Subject</dt>
              <dd className="font-medium">{subject}</dd>
            </dl>
            <div tabIndex={0} role="region" aria-label="Text of the email" className="max-h-[42dvh] overflow-y-auto rounded-lg border border-line bg-page p-3 wrap-anywhere whitespace-pre-line">
              {body}
            </div>
            {long && (
              <Message tone="warning">
                This email is too long to open by itself. Press <strong>Copy</strong> first, then open Gmail and paste the text there.
              </Message>
            )}
            <p className="text-muted">Nothing is sent yet. Your Gmail opens with this draft, and you press Send there. You can still change it.</p>
            <div className="flex flex-wrap gap-3">
              <a href={gmailAddress(from, to, draft)} target="_blank" rel="noopener noreferrer" className={buttonClass} onClick={() => setOpened(true)}>
                Open in Gmail
              </a>
              <a href={mailtoAddress(to, draft)} className={quietButtonClass} onClick={() => setOpened(true)}>
                Open in the email app (phone)
              </a>
              <CopyButton text={body} what="the text" />
              <button type="button" className={quietButtonClass} onClick={() => dialog.current?.close()}>
                Close
              </button>
            </div>
            {opened && markSent && (
              <Message tone="info">
                <p className="mb-2 font-semibold">Did you press Send in your email?</p>
                <ActionForm
                  action={async () => {
                    const result = await markSent();
                    if (!result.error) dialog.current?.close();
                    return result;
                  }}
                  submit="Yes, mark as emailed"
                />
              </Message>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
