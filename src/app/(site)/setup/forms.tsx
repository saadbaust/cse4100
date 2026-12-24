"use client";

import { useActionState, useState, useTransition } from "react";
import { CopyButton } from "@/components/copy-button";
import { Field, FormError, SubmitButton } from "@/components/form";
import { buttonClass, Message } from "@/components/ui";
import { finish, type FormState, resumeOnThisDevice, saveGoogleValues, showRecoveryCode } from "./actions";

export function GoogleValueFields() {
  return (
    <>
      <Field label="Client ID" name="clientId" hint="Ends with .apps.googleusercontent.com" required autoComplete="off" spellCheck={false} />
      <Field label="Client Secret" name="clientSecret" type="password" required autoComplete="off" />
    </>
  );
}

export function GoogleValuesForm() {
  const [state, action] = useActionState<FormState, FormData>(saveGoogleValues, {});
  return (
    <form action={action} className="space-y-4">
      <GoogleValueFields />
      <FormError message={state.error} />
      <SubmitButton busy="Asking Google…">Test and save</SubmitButton>
    </form>
  );
}

export function ResumeForm() {
  const [state, action] = useActionState<FormState, FormData>(resumeOnThisDevice, {});
  return (
    <form action={action} className="space-y-4">
      <Field
        label="Client Secret"
        name="clientSecret"
        type="password"
        hint="Setup was started in another browser. Enter the same Client Secret to continue here."
        required
        autoComplete="off"
      />
      <FormError message={state.error} />
      <SubmitButton>Continue here</SubmitButton>
    </form>
  );
}

export function RecoveryCode({ code }: { code: string }) {
  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-line bg-page p-4 text-center font-mono text-base font-semibold wrap-anywhere" data-testid="recovery-code">
        {code}
      </p>
      <CopyButton text={code} what="the recovery code" />
      <Message tone="warning">
        Save this code now, for example in your password manager or on paper. It is shown only once and can&apos;t be found
        again.
      </Message>
    </div>
  );
}

export function FinishSteps() {
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, startTransition] = useTransition();
  const [state, action] = useActionState<FormState, FormData>(finish, {});

  if (!code) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          disabled={busy}
          className={`${buttonClass} disabled:opacity-70`}
          onClick={() =>
            startTransition(async () => {
              const result = await showRecoveryCode().catch(() => ({ code: null }));
              setCode(result.code);
              setFailed(!result.code);
            })
          }
        >
          {busy ? "Please wait…" : "Show my recovery code"}
        </button>
        <FormError message={failed ? "The code could not be created. Reload the page and try again." : undefined} />
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <RecoveryCode code={code} />
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="saved" required className="size-5 accent-green" />I have saved the recovery code
      </label>
      <FormError message={state.error} />
      <SubmitButton>Finish setup</SubmitButton>
    </form>
  );
}
