"use client";

import { startTransition, useActionState, useRef } from "react";
import { Field, FormError, TextArea } from "@/components/form";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import type { FormState } from "@/lib/form-state";

type Props = {
  kind: "company" | "reminder";
  teamIds: string[];
  to: string;
  subject: string;
  body: string;
  /** Without a connected email account, the text can still be copied. */
  canSend: boolean;
  send: (form: FormData) => Promise<FormState>;
  sentByHand: (form: FormData) => Promise<FormState>;
};
type Job = { form: FormData; how: "send" | "by-hand" };

export function EmailForm({ kind, teamIds, to, subject, body, canSend, send, sentByHand }: Props) {
  const element = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState<FormState & { copied?: boolean }, Job | "copied" | "not-copied">(async (_before, job) => {
    if (job === "copied") return { copied: true };
    if (job === "not-copied") return { error: "Your browser did not allow copying. Select the text and copy it." };
    return job.how === "send" ? send(job.form) : sentByHand(job.form);
  }, {});

  const start = (how: Job["how"], question: (address: string) => string) => {
    if (!element.current?.reportValidity()) return;
    const form = new FormData(element.current);
    if (window.confirm(question(String(form.get("to"))))) startTransition(() => run({ form, how }));
  };
  const copy = async () => {
    const form = new FormData(element.current!);
    const text = `To: ${form.get("to")}\nSubject: ${form.get("subject")}\n\n${form.get("body")}`;
    const done = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    startTransition(() => run(done ? "copied" : "not-copied"));
  };

  return (
    <form
      ref={element}
      method="post"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend && !pending) start("send", (address) => `Send this email to ${address}?`);
      }}
    >
      <input type="hidden" name="kind" value={kind} />
      {teamIds.map((team) => (
        <input key={team} type="hidden" name="teamIds" value={team} />
      ))}
      <Field label="To" name="to" type="email" defaultValue={to} required maxLength={254} />
      <Field label="Subject" name="subject" defaultValue={subject} required maxLength={200} />
      <TextArea label="Text" name="body" defaultValue={body} required maxLength={10_000} rows={20} />
      <FormError message={state.error} />
      <div role="status">{state.copied && !pending && <Message tone="success">Copied. Paste it into your email program.</Message>}</div>
      <div className="flex flex-col gap-3 sm:flex-row">
        {canSend && (
          <button type="submit" disabled={pending} className={`${buttonClass} disabled:opacity-70`}>
            {pending ? "Please wait…" : "Send email"}
          </button>
        )}
        <button type="button" disabled={pending} className={quietButtonClass} onClick={copy}>
          Copy email
        </button>
        <button
          type="button"
          disabled={pending}
          className={quietButtonClass}
          onClick={() => start("by-hand", (address) => `Did you already send this email to ${address} yourself?`)}
        >
          Mark as sent
        </button>
      </div>
    </form>
  );
}
