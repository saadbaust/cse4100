import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-white p-4 shadow-xs sm:p-5 ${className}`}>{children}</section>;
}

export function PageHeading({ title, children, side }: { title: string; children?: ReactNode; side?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {children && <p className="mt-1 max-w-3xl wrap-anywhere text-muted">{children}</p>}
      </div>
      {side}
    </div>
  );
}

const tones = {
  info: "bg-info-light text-info",
  warning: "bg-warning-light text-warning",
  success: "bg-green-light text-green-dark",
  error: "bg-error-light text-error",
  neutral: "bg-slate text-ink",
  gold: "bg-gold-light text-gold",
};
type Tone = keyof typeof tones;

export function Message({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <div className={`rounded-lg px-3.5 py-2.5 ${tones[tone]}`}>{children}</div>;
}

export function Label({ tone, children }: { tone: Tone; children: ReactNode }) {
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
        <div key={label} className="flex flex-col-reverse justify-end rounded-xl border border-line bg-white px-4 py-3.5 shadow-xs">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="text-2xl font-bold tracking-tight">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Wide tables scroll inside their own box, also with the keyboard. "relative" keeps hidden text inside it too. */
export function TableBox({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-xl border border-line bg-white shadow-xs">
      <table className="w-full text-left [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-1.5 [&_th]:bg-page [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-semibold [&_th]:whitespace-nowrap">
        {children}
      </table>
    </div>
  );
}

export const linkClass = "inline-flex min-h-11 items-center font-medium text-green underline underline-offset-2 hover:text-green-dark sm:min-h-7";

const button = "inline-flex min-h-11 items-center justify-center rounded-md px-3 text-center font-medium shadow-xs sm:min-h-8.5";
export const buttonClass = `${button} bg-green text-white hover:bg-green-dark`;
export const quietButtonClass = `${button} border border-field bg-white hover:bg-page`;
/** For buttons that take something away. */
export const dangerButtonClass = `${button} border border-error/30 bg-white text-error hover:bg-error-light`;
