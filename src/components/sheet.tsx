import type { ReactNode } from "react";

/** A table that looks like a spreadsheet: lines between all cells, and headings that stay in sight. */
export function Sheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative max-h-[75vh] overflow-auto rounded-xl border border-field bg-white shadow-xs">
      <table className="w-full border-separate border-spacing-0 text-left [&_td]:border-r [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-1 [&_th]:sticky [&_th]:top-0 [&_th]:z-1 [&_th]:border-r [&_th]:border-b [&_th]:border-field [&_th]:bg-slate [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-xs [&_th]:font-semibold [&_th]:whitespace-nowrap">
        {children}
      </table>
    </div>
  );
}

export const sheetLink = "inline-flex min-h-11 items-center font-medium underline underline-offset-2 sm:min-h-6";

const colours = [
  "bg-[#dcfce7]", "bg-[#dbeafe]", "bg-[#fef3c7]", "bg-[#fce7f3]", "bg-[#ede9fe]",
  "bg-[#ccfbf1]", "bg-[#ffedd5]", "bg-[#e0f2fe]", "bg-[#fae8ff]", "bg-[#ecfccb]",
];

/** Neighbouring groups get different colours. The group is always written too, so nobody needs the colour. */
export const groupColour = (number: number | null | undefined) => (number ? colours[(number - 1) % colours.length] : undefined);
