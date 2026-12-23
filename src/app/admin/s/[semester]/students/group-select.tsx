"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/form-state";

type Props = {
  student: string;
  current: string;
  /** What is shown for a student without a group. */
  none: string;
  groups: { id: string; name: string }[];
  move: (state: FormState, form: FormData) => Promise<FormState>;
};

/** Nothing is saved until "Save" is pressed, because the arrow keys also change a list. */
export function GroupSelect({ student, current, none, groups, move }: Props) {
  const [chosen, setChosen] = useState(current);
  const [state, save, pending] = useActionState(move, {});
  return (
    <form action={save} className="flex items-center gap-1.5">
      <select
        name="team"
        aria-label={`Group of ${student}`}
        value={chosen}
        disabled={pending}
        onChange={(event) => setChosen(event.currentTarget.value)}
        className="min-h-11 rounded border border-field bg-white px-1.5 text-base font-medium sm:min-h-7 sm:text-sm"
      >
        <option value="">{none}</option>
        {groups.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
        <option value="new">+ New group</option>
      </select>
      {(chosen !== current || pending) && (
        <button type="submit" disabled={pending} className="min-h-11 rounded bg-green px-2 font-medium text-white hover:bg-green-dark sm:min-h-7">
          {pending ? "…" : "Save"}
          <span className="sr-only"> the group of {student}</span>
        </button>
      )}
      <span role="alert" className="max-w-56 text-xs text-error">
        {state.error}
      </span>
    </form>
  );
}
