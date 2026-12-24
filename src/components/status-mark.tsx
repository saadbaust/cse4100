/** A green tick when something is done, a yellow warning sign when it is missing. The word is always there for screen readers. */
export function StatusMark({ done, text }: { done: boolean; text: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold ${done ? "text-green-dark" : "text-warning"}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0">
        {done ? (
          <>
            <circle cx="12" cy="12" r="10" className="fill-green" />
            <path d="m7.5 12.5 3 3 6-6.5" className="fill-none stroke-white stroke-[2.4] [stroke-linecap:round] [stroke-linejoin:round]" />
          </>
        ) : (
          <>
            <path d="M12 3.2 1.9 20.4a.8.8 0 0 0 .7 1.2h18.8a.8.8 0 0 0 .7-1.2z" className="fill-[#f5b83d]" />
            <path d="M12 9.5v5m0 3v.1" className="fill-none stroke-ink stroke-[2.2] [stroke-linecap:round]" />
          </>
        )}
      </svg>
      {text}
    </span>
  );
}
