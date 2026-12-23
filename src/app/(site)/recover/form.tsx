"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormError, SubmitButton } from "@/components/form";
import { buttonClass, Message } from "@/components/ui";
import { GoogleValueFields, RecoveryCode } from "../setup/forms";
import { recover, type RecoveryState } from "./actions";

export function RecoverForm() {
  const [state, action] = useActionState<RecoveryState, FormData>(recover, {});
  if (state.newCode) {
    return (
      <div className="space-y-4">
        <Message tone="success">Google login works again. Your old recovery code can&apos;t be used any more.</Message>
        <h2 className="font-semibold">Your new recovery code</h2>
        <RecoveryCode code={state.newCode} />
        <Link href="/" className={buttonClass}>
          I have saved it, go to sign-in
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <Field label="Recovery code" name="recoveryCode" required autoComplete="off" spellCheck={false} />
      <GoogleValueFields />
      <FormError message={state.error} />
      <SubmitButton busy="Checking…">Repair Google login</SubmitButton>
    </form>
  );
}
