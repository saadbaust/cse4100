import type { ReactNode } from "react";

/** Names and values, such as "Company: …". Empty values are left out. */
export function Details({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 wrap-anywhere sm:grid-cols-2">
      {rows.map(([label, value]) =>
        value ? (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
