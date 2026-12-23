"use client";

import { type KeyboardEvent, type RefObject, useId, useRef, useState } from "react";
import { quietButtonClass } from "@/components/ui";

export type Student = { id: string; studentId: string; name: string };
type Result = Student & { assigned: boolean };

type Props = {
  label: string;
  hint: string;
  required?: boolean;
  /** Students who are already chosen in this form. */
  chosen: Student[];
  onPick: (student: Student) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Only for teachers. Leaders always search in their own semester. */
  semesterId?: string;
};

export function StudentSearch({ label, hint, required, chosen, onPick, inputRef, semesterId }: Props) {
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);
  const [text, setText] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [active, setActive] = useState(-1);
  const [note, setNote] = useState("");

  const reason = (student: Result) =>
    student.assigned ? "Assigned" : chosen.some((other) => other.id === student.id) ? "Already chosen" : null;

  function show(list: Result[], message: string) {
    setResults(list);
    setActive(-1);
    setNote(message);
  }

  async function search(query: string, turn: number) {
    let answer: { students?: Result[]; error?: string };
    try {
      answer = await (await fetch(`/api/students/search?q=${encodeURIComponent(query)}${semesterId ? `&semester=${semesterId}` : ""}`)).json();
    } catch {
      answer = { error: "The search did not work. Check your internet connection." };
    }
    // An older, slower answer must not replace a newer one.
    if (turn !== latest.current) return;
    const list = answer.students ?? [];
    show(list, answer.error ?? (list.length === 0 ? "No student found. Check the spelling, or ask your course teacher." : ""));
  }

  function change(input: HTMLInputElement) {
    const query = input.value;
    setText(query);
    // Text that was typed but not chosen would otherwise be lost without a warning.
    input.setCustomValidity(query.trim() ? "Choose a student from the list below this field, or empty the field." : "");
    clearTimeout(timer.current);
    const turn = ++latest.current;
    if ([...query.trim()].length < 3) return show([], query.trim() ? "Type at least 3 characters." : "");
    timer.current = setTimeout(() => void search(query, turn), 300);
  }

  function pick(student: Result, input: HTMLInputElement | null) {
    if (reason(student)) return;
    latest.current++;
    input?.setCustomValidity("");
    setText("");
    show([], "");
    onPick({ id: student.id, studentId: student.studentId, name: student.name });
  }

  function useKey(event: KeyboardEvent<HTMLInputElement>) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length > 0) {
      event.preventDefault();
      setActive((active + step + results.length + (active < 0 && step < 0 ? 1 : 0)) % results.length);
    } else if (event.key === "Enter") {
      // Enter chooses a student. It must not send the form.
      event.preventDefault();
      const student = results[active] ?? (results.length === 1 ? results[0] : undefined);
      if (student) pick(student, event.currentTarget);
    } else if (event.key === "Escape") {
      show([], "");
    }
  }

  const field = useRef<HTMLInputElement>(null);
  const input = inputRef ?? field;
  return (
    <div className="relative">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {label}
      </label>
      <p id={`${id}-hint`} className="text-xs text-muted">
        {hint}
      </p>
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
        required={required}
        value={text}
        onChange={(event) => change(event.currentTarget)}
        onKeyDown={useKey}
        className="mt-1 block min-h-11 w-full rounded-md border border-field bg-white px-2.5 text-base shadow-xs sm:min-h-8.5 sm:text-sm"
      />
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        hidden={results.length === 0}
        className="absolute z-10 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-muted bg-white shadow-lg"
      >
        {results.map((student, index) => {
          const disabled = reason(student);
          return (
            <li
              key={student.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              aria-disabled={disabled !== null}
              // Keeps the cursor in the field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(student, input.current)}
              className={`flex min-h-11 items-center justify-between gap-3 px-3 py-2 ${index === active ? "bg-green-light" : ""} ${disabled ? "text-muted" : "cursor-pointer hover:bg-green-light"}`}
            >
              <span className="min-w-0 break-words">
                <span className="font-medium">{student.studentId}</span> {student.name}
              </span>
              {disabled && <span className="shrink-0 text-xs">{disabled}</span>}
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-xs text-muted">
        {results.length > 0 ? <span className="sr-only">{results.length} students found.</span> : note}
      </p>
    </div>
  );
}

export function Chosen({ student, action, onClick }: { student: Student; action: string; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-green-light px-3 py-2">
      <span className="min-w-0 break-words">
        <span className="font-medium">{student.studentId}</span> {student.name}
      </span>
      <button type="button" onClick={onClick} className={`${quietButtonClass} shrink-0`}>
        {action}
        <span className="sr-only"> {student.studentId}</span>
      </button>
    </div>
  );
}

/** Search field with the list of chosen students below it. */
export function StudentList({
  label,
  hint,
  listLabel,
  value,
  taken,
  onChange,
  semesterId,
}: {
  label: string;
  hint: string;
  listLabel: string;
  value: Student[];
  /** Students who can't be chosen, because they are already named somewhere else. */
  taken: Student[];
  onChange: (students: Student[]) => void;
  semesterId?: string;
}) {
  const search = useRef<HTMLInputElement>(null);
  return (
    <>
      <StudentSearch
        label={label}
        hint={hint}
        chosen={[...taken, ...value]}
        onPick={(student) => onChange([...value, student])}
        inputRef={search}
        semesterId={semesterId}
      />
      {value.length > 0 && (
        <ul aria-label={listLabel} className="space-y-2">
          {value.map((student) => (
            <li key={student.id}>
              <Chosen
                student={student}
                action="Remove"
                onClick={() => {
                  onChange(value.filter(({ id }) => id !== student.id));
                  search.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
