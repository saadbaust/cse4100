"use client";

import { type ComponentProps, type ReactNode, startTransition, useActionState, useId, useRef, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, Card, dangerButtonClass, Message, quietButtonClass } from "@/components/ui";
import type { FormState } from "@/lib/form-state";

/** Large enough for a thumb, and small on a computer. Phones zoom in when the text is smaller than 16 px. */
const inputClass =
  "mt-1 block min-h-11 w-full rounded-md border border-field bg-white px-2.5 text-base shadow-xs placeholder:text-muted sm:min-h-8.5 sm:text-sm";
const labelClass = "block text-xs font-medium text-muted";

type FieldProps = ComponentProps<"input"> & { label: string; hint?: ReactNode };

export function Field({ label, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={`${inputClass} ${input.type === "file" ? "py-2 sm:py-1" : ""}`}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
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
  return <div role="alert" className="empty:mb-0">{message && <Message tone="error">{message}</Message>}</div>;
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

const never = () => () => undefined;

/**
 * When a page starts to work, React puts the first text back into a large text field. What someone
 * typed before that moment would be lost without a sign, so typing is possible only afterwards.
 */
export function TextArea({ label, hint, ...area }: ComponentProps<"textarea"> & { label: string; hint?: ReactNode }) {
  const id = useId();
  const isReady = useSyncExternalStore(never, () => true, () => false);
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <textarea rows={3} {...area} readOnly={!isReady} id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={`${inputClass} py-2 sm:py-1.5`} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

type SelectProps = ComponentProps<"select"> & { label: string; options: { value: string | number; label: string }[] };

export function SelectField({ label, options, ...select }: SelectProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClass}>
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
    <label className="flex min-h-11 items-center gap-2.5 sm:min-h-8">
      <input {...input} type="checkbox" className="size-5 shrink-0 accent-green sm:size-4" />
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
  /** "quiet" is a white button, "danger" a red one that takes something away. */
  look?: "quiet" | "danger";
  /** Puts the fields and the button in one row on a computer. */
  inline?: boolean;
  /** Lets fields outside the form belong to it. */
  id?: string;
};

const looks = { quiet: quietButtonClass, danger: dangerButtonClass };

/** Keeps what the person typed when something has to be corrected. React would empty the fields. */
export function ActionForm({ action, submit, busy = "Saving…", children, confirm, clearAfterSaving, look, inline, id }: ActionFormProps) {
  const element = useRef<HTMLFormElement>(null);
  const [state, send, pending] = useActionState<FormState, FormData>(async (previous, form) => {
    const result = await action(previous, form);
    if (clearAfterSaving && result.saved) element.current?.reset();
    return result;
  }, {});
  const button = (
    <button type="submit" disabled={pending} className={`${look ? looks[look] : buttonClass} w-full disabled:opacity-70 sm:w-auto`}>
      {pending ? busy : submit}
    </button>
  );
  return (
    <form
      ref={element}
      id={id}
      method="post"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const form = new FormData(event.currentTarget);
        startTransition(() => send(form));
      }}
    >
      <div className={inline ? "space-y-4 sm:flex sm:flex-wrap sm:items-start sm:gap-3 sm:space-y-0 sm:[&>div:not(:last-child)]:min-w-56" : "space-y-4 empty:mb-0"}>
        {children}
        {inline && <div className="sm:pt-5">{button}</div>}
      </div>
      <FormError message={state.error} />
      <div role="status" className="empty:mb-0">{state.saved && !pending && <Message tone="success">{state.saved}</Message>}</div>
      {!inline && button}
    </form>
  );
}

/** A titled group of fields. */
export function FormPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <fieldset className="min-w-0 space-y-4">
        <legend className="mb-3 text-base font-semibold">{title}</legend>
        {children}
      </fieldset>
    </Card>
  );
}
