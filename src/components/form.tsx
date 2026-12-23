"use client";

import { type ComponentProps, type ReactNode, startTransition, useActionState, useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, Message, quietButtonClass } from "@/components/ui";
import type { FormState } from "@/lib/form-state";

const inputClass = "mt-1 block min-h-11 w-full rounded-lg border border-muted bg-white px-3";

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
        className={`${inputClass} ${input.type === "file" ? "py-2" : ""}`}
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

/** Refuses files that are too large before they are sent. */
export function FileField({ maxMegabytes, ...field }: FieldProps & { maxMegabytes: number }) {
  return (
    <Field
      {...field}
      type="file"
      required
      onChange={({ currentTarget }) => {
        const tooLarge = (currentTarget.files?.[0]?.size ?? 0) > maxMegabytes * 1_000_000;
        currentTarget.setCustomValidity(tooLarge ? `The file must be smaller than ${maxMegabytes} MB.` : "");
        currentTarget.reportValidity();
      }}
    />
  );
}

type SelectProps = ComponentProps<"select"> & { label: string; options: { value: string | number; label: string }[] };

export function SelectField({ label, options, ...select }: SelectProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <select {...select} id={id} className={inputClass}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Checkbox({ children, ...input }: ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input {...input} type="checkbox" className="size-5 shrink-0 accent-green" />
      <span>{children}</span>
    </label>
  );
}

type ActionFormProps = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  busy?: string;
  children?: ReactNode;
  /** Asks this question before sending. */
  confirm?: string;
  /** Empties the fields after saving, for forms that add things to a list. */
  clearAfterSaving?: boolean;
  quiet?: boolean;
};

/** Keeps what the person typed when something has to be corrected. React would empty the fields. */
export function ActionForm({ action, submit, busy = "Saving…", children, confirm, clearAfterSaving, quiet }: ActionFormProps) {
  const element = useRef<HTMLFormElement>(null);
  const [state, send, pending] = useActionState<FormState, FormData>(async (previous, form) => {
    const result = await action(previous, form);
    if (clearAfterSaving && result.saved) element.current?.reset();
    return result;
  }, {});
  return (
    <form
      ref={element}
      method="post"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const form = new FormData(event.currentTarget);
        startTransition(() => send(form));
      }}
    >
      {children}
      <FormError message={state.error} />
      <div role="status">{state.saved && !pending && <Message tone="success">{state.saved}</Message>}</div>
      <button type="submit" disabled={pending} className={`${quiet ? quietButtonClass : buttonClass} w-full disabled:opacity-70 sm:w-auto`}>
        {pending ? busy : submit}
      </button>
    </form>
  );
}
