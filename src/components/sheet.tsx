import type { ReactNode } from "react";

/** The look of every list, the same as in "Course Choice": a sheet with thin lines, small text and a grey first row. */
export function Sheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-xl border border-line bg-white shadow-sm">
      <table className="w-full border-collapse text-left text-xs [&_tbody_tr:hover]:bg-slate-50 [&_td]:border [&_td]:border-slate-200 [&_tbody_td]:h-7 [&_td]:px-1.5 [&_td]:py-0.5 [&_thead]:bg-slate-100 [&_thead]:text-[11px] [&_thead]:text-slate-700 [&_thead_th]:border [&_thead_th]:border-slate-300 [&_thead_th]:px-1.5 [&_thead_th]:py-1 [&_thead_th]:font-bold [&_thead_th]:whitespace-nowrap">
        {children}
      </table>
    </div>
  );
}

/** A green row above the rows that belong together, such as "Group 01  4 students". */
export function SheetBand({ columns, title, children }: { columns: number; title: string; children?: ReactNode }) {
  return (
    <tr className="bg-brand-50!">
      <th scope="colgroup" colSpan={columns} className="border border-slate-200 px-2 py-1 text-left font-semibold text-brand-900">
        {/* Stays in sight when a wide list is scrolled to the side. */}
        <span className="sticky left-2">
          {title}
          <span className="ml-3 font-normal text-slate-600">{children}</span>
        </span>
      </th>
    </tr>
  );
}

/** The last row of a list. */
export function SheetTotal({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <tfoot>
      <tr className="bg-slate-100 font-semibold">
        <td colSpan={columns} className="py-1! text-right">
          <span className="sticky right-2">{children}</span>
        </td>
      </tr>
    </tfoot>
  );
}

type Tint = keyof typeof tints;
/** Colours for single cells. */
export const tints = { blue: "bg-sky-100", green: "bg-emerald-100", amber: "bg-orange-100", red: "bg-red-100", empty: "bg-amber-50" };

type BarProps = { items: { label: string; value: ReactNode; /** Green when it is false, red when it is true. */ bad?: boolean }[]; legend?: { tint: Tint; label: string }[] };

/** The numbers above a list in one line, with the meaning of the colours. */
export function SheetBar({ items, legend = [] }: BarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border border-line bg-white px-4 py-2 shadow-sm">
      <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        {items.map(({ label, value, bad }) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className={`font-semibold tabular-nums ${bad === undefined ? "" : bad ? "text-red-700" : "text-emerald-700"}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {legend.length > 0 && (
        <ul className="flex flex-wrap items-center gap-2 text-xs text-slate-500 sm:ml-auto" aria-label="Colours">
          {legend.map(({ tint, label }) => (
            <li key={label} className="flex items-center gap-2">
              <span aria-hidden="true" className={`h-3 w-4 ${tints[tint]} ${tint === "empty" ? "ring-1 ring-amber-200" : ""}`} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** For the serial number at the start of a row. */
export const serialCell = "w-8 text-center text-slate-500 tabular-nums";
/** For IDs. */
export const codeText = "font-mono font-semibold whitespace-nowrap";
/** For short words and numbers. */
export const centerCell = "text-center whitespace-nowrap tabular-nums";

const statusColours = { success: "text-emerald-700", warning: "text-amber-700", error: "text-red-700", info: "text-sky-800", neutral: "text-slate-500" };

/** A status in a list is a coloured word and not a label with a background. */
export function StatusText({ tone, children }: { tone: keyof typeof statusColours; children: ReactNode }) {
  return <span className={`block font-semibold whitespace-nowrap ${statusColours[tone]}`}>{children}</span>;
}

/** Names stay in one line. Only an extremely long one is cut, and it can be read by pointing at it. */
export function OneLine({ children, className = "max-w-72" }: { children: string | null | undefined; className?: string }) {
  return (
    <span className={`block truncate ${className}`} title={children ?? undefined}>
      {children}
    </span>
  );
}

/** A name that opens a page. On a phone it is higher, so that a thumb hits it. */
export const sheetLink = "inline-flex min-h-8 items-center hover:text-brand-700 hover:underline sm:min-h-0";
/** A small button that fits inside a row. */
export const sheetButton =
  "inline-flex h-8 cursor-pointer items-center gap-1 rounded-sm border border-slate-300 bg-white px-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:border-brand-400 hover:bg-brand-50 sm:h-6";

const colours = [
  "bg-sky-100", "bg-emerald-100", "bg-orange-100", "bg-violet-100", "bg-teal-100",
  "bg-pink-100", "bg-yellow-100", "bg-indigo-100", "bg-lime-100", "bg-fuchsia-100",
];

/** Neighbouring groups get different colours. The group is always written too, so nobody needs the colour. */
export const groupColour = (number: number | null | undefined) => (number ? colours[(number - 1) % colours.length] : undefined);
