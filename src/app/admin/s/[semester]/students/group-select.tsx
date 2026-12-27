"use client";

import { useActionState, useCallback, useState } from "react";
import { move } from "./actions";

type Props = {
  semesterId: string;
  id: string;
  student: string;
  current: string;
  /** What is shown for a student without a group. */
  none: string;
  groups: { id: string; name: string }[];
};

/** Nothing is saved until "Save" is pressed, because the arrow keys also change a list. */
export function GroupSelect({ semesterId, id: studentId, student, current, none, groups }: Props) {
  const [chosen, setChosen] = useState(current);
  // A class has hundreds of these fields. All groups in every field would make the page very heavy.
  const [touched, setTouched] = useState(false);
  // Somebody may have reached the field before the page was ready.
  const notice = useCallback((field: HTMLSelectElement | null) => {
    if (field && field === document.activeElement) setTouched(true);
  }, []);
  const offered = touched ? groups : groups.filter(({ id }) => id === current);
  const [state, save, pending] = useActionState(move.bind(null, semesterId, studentId), {});
  return (
    <form action={save} className="flex items-center gap-1 pr-1">
      <select
        ref={notice}
        name="team"
        aria-label={`Group of ${student}`}
        value={chosen}
        disabled={pending}
        onPointerDown={() => setTouched(true)}
        onFocus={() => setTouched(true)}
        onChange={(event) => setChosen(event.currentTarget.value)}
        className="h-8 min-w-26 cursor-pointer rounded-sm border border-transparent bg-transparent px-1 text-base font-semibold hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none sm:h-6 sm:text-xs"
      >
        <option value="">{none}</option>
        {offered.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
        {touched && <option value="new">+ New group</option>}
      </select>
      {(chosen !== current || pending) && (
        <button type="submit" disabled={pending} className="h-8 cursor-pointer rounded-sm bg-brand-600 px-2 text-[11px] font-semibold text-white hover:bg-brand-700 sm:h-6">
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
