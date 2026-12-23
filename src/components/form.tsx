"use client";

import { type ComponentProps, type ReactNode, useId } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, Message } from "@/components/ui";

type FieldProps = ComponentProps<"input"> & { label: string; hint?: ReactNode };

export function Field({ label, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      <input
        {...input}
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-1 block min-h-11 w-full rounded-lg border border-muted bg-white px-3"
      />
    </div>
  );
}

export function SubmitButton({ children, busy = "Please wait…" }: { children: ReactNode; busy?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${buttonClass} w-full disabled:opacity-70 sm:w-auto`}>
      {pending ? busy : children}
    </button>
  );
}

/** Screen readers announce the text when it appears. */
export function FormError({ message }: { message: string | undefined }) {
  return <div role="alert">{message && <Message tone="error">{message}</Message>}</div>;
}
