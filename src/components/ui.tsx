import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-white p-5 ${className}`}>{children}</section>;
}

export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children && <p className="mt-1 max-w-prose text-muted">{children}</p>}
    </div>
  );
}

const tones = {
  info: "bg-info-light text-info",
  warning: "bg-warning-light text-warning",
  success: "bg-green-light text-green-dark",
  error: "border border-error bg-white text-error",
  neutral: "bg-page text-muted",
};
type Tone = keyof typeof tones;

export function Message({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <div className={`rounded-lg px-4 py-3 ${tones[tone]}`}>{children}</div>;
}

export function Label({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-md whitespace-nowrap px-2 py-0.5 text-sm font-medium ${tones[tone]}`}>{children}</span>
  );
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="py-10 text-center">
      <h2 className="font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>
    </Card>
  );
}

/** Wide tables scroll inside their own box, also with the keyboard. "relative" keeps hidden text inside it too. */
export function TableBox({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full text-left [&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-2 [&_th]:px-4 [&_th]:py-3 [&_th]:font-medium [&_th]:whitespace-nowrap">
        {children}
      </table>
    </div>
  );
}

export const linkClass = "inline-flex min-h-11 items-center font-medium text-green underline underline-offset-2 hover:text-green-dark";

export const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-green px-5 font-medium text-white hover:bg-green-dark";

export const quietButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-muted bg-white px-4 font-medium hover:bg-page";
