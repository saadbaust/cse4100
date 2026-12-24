import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5 ${className}`}>{children}</section>;
}

export function PageHeading({ title, children, side }: { title: string; children?: ReactNode; side?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold sm:text-2xl">{title}</h1>
        {children && <p className="mt-1 max-w-3xl wrap-anywhere text-muted">{children}</p>}
      </div>
      {side}
    </div>
  );
}

const tones = {
  info: "bg-sky-100 text-sky-800",
  warning: "bg-amber-100 text-amber-800",
  success: "bg-emerald-100 text-emerald-800",
  error: "bg-red-100 text-red-800",
  neutral: "bg-slate-200 text-slate-700",
  gold: "bg-amber-100 text-amber-800",
};
const messages = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  error: "border-red-200 bg-red-50 text-red-800",
};

export function Message({ tone, children }: { tone: keyof typeof messages; children: ReactNode }) {
  return <div className={`rounded-lg border px-4 py-2 ${messages[tone]}`}>{children}</div>;
}

export function Label({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="py-10 text-center">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>
    </Card>
  );
}

/** Large numbers with a small text below. */
export function Numbers({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse justify-end rounded-xl border border-line bg-white p-3 shadow-sm sm:p-4">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="text-xl font-bold tabular-nums sm:text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const linkClass = "inline-flex min-h-11 items-center text-green underline underline-offset-2 hover:text-green-dark sm:min-h-7";

const button = "inline-flex min-h-11 items-center cursor-pointer justify-center rounded-md px-3 text-center font-medium shadow-sm transition";
export const buttonClass = `${button} bg-green text-white hover:bg-green-dark sm:min-h-8`;
export const quietButtonClass = `${button} border border-field bg-white text-slate-700 hover:bg-slate-50 sm:min-h-8.5`;
/** For buttons that take something away. */
export const dangerButtonClass = `${button} border border-red-200 bg-white text-red-700 hover:bg-red-50 sm:min-h-8.5`;
