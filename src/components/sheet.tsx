import type { ReactNode } from "react";

/** The look of every list: white rows with thin lines, a grey heading that stays in sight, and colour only in single cells. */
export function Sheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative max-h-[75vh] overflow-auto rounded-xl border border-line bg-white shadow-sm">
      <table className="w-full border-separate border-spacing-0 text-left [&_tbody_tr:last-child>*]:border-b-0 [&_td]:border-r [&_td]:border-b [&_td]:border-line [&_td]:px-2 [&_td]:py-1.5 [&_td:last-child]:border-r-0 [&_th:last-child]:border-r-0 [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-1 [&_thead_th]:border-r [&_thead_th]:border-b [&_thead_th]:border-field [&_thead_th]:bg-head [&_thead_th]:px-2 [&_thead_th]:py-2.5 [&_thead_th]:text-xs [&_thead_th]:font-bold [&_thead_th]:whitespace-nowrap">
        {children}
      </table>
    </div>
  );
}

/** A green line above the rows that belong together, such as "Group 01  4 students". */
export function SheetBand({ columns, title, children }: { columns: number; title: string; children?: ReactNode }) {
  return (
    <tr>
      <th scope="colgroup" colSpan={columns} className="border-b border-line bg-band px-2 py-1.5 text-left font-normal">
        {/* Stays in sight when a wide list is scrolled to the side. */}
        <span className="sticky left-2">
          <span className="mr-3 font-bold text-green-dark">{title}</span>
          <span className="text-xs text-muted">{children}</span>
        </span>
      </th>
    </tr>
  );
}

/** The last line of a list. */
export function SheetTotal({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <tfoot>
      <tr>
        <td colSpan={columns} className="border-t border-b-0! bg-head text-right font-bold">
          <span className="sticky right-2">{children}</span>
        </td>
      </tr>
    </tfoot>
  );
}

type Tint = keyof typeof tints;
/** Colours for single cells. */
export const tints = { blue: "bg-[#dff2fe]", green: "bg-[#d0fae5]", amber: "bg-[#ffedd4]", red: "bg-[#ffe2e2]", empty: "bg-[#f3f7fa]" };

type BarProps = { items: { label: string; value: ReactNode; strong?: boolean }[]; legend?: { tint: Tint | "outline"; label: string }[] };

/** The numbers above a list in one line, with the meaning of the colours. */
export function SheetBar({ items, legend = [] }: BarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl border border-line bg-white px-4 py-2.5 shadow-sm">
      <dl className="flex flex-wrap gap-x-6 gap-y-1">
        {items.map(({ label, value, strong }) => (
          <div key={label} className="flex gap-1.5">
            <dt className="text-muted">{label}</dt>
            <dd className={`font-bold ${strong ? "text-green" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {legend.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Colours">
          {legend.map(({ tint, label }) => (
            <li key={label} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-3.5 w-5 ${tint === "outline" ? "border-2 border-green" : `border border-line ${tints[tint]}`}`} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** For the serial number at the start of a row. */
export const serialCell = "w-9 text-center text-xs text-muted";
/** For IDs, codes and group numbers. */
export const codeText = "font-mono font-bold whitespace-nowrap";
/** For short words and numbers. */
export const centerCell = "text-center whitespace-nowrap";
/** The cell that a reader looks for first, such as the leader of a group. */
export const outlinedCell = "outline-2 -outline-offset-2 outline-green";

const statusColours = { success: "text-green-dark", warning: "text-warning", error: "text-error", info: "text-info", neutral: "text-muted" };

/** A status in a list is a bold word and not a label with a background. */
export function StatusText({ tone, children }: { tone: keyof typeof statusColours; children: ReactNode }) {
  return <span className={`block font-bold whitespace-nowrap ${statusColours[tone]}`}>{children}</span>;
}

export const sheetLink = "inline-flex min-h-11 items-center gap-1.5 font-medium underline decoration-field underline-offset-2 hover:text-green hover:decoration-green sm:min-h-6";

const colours = [
  "bg-[#dff2fe]", "bg-[#d0fae5]", "bg-[#ffedd4]", "bg-[#fce7f3]", "bg-[#ede9fe]",
  "bg-[#ccfbf1]", "bg-[#fef3c7]", "bg-[#dbeafe]", "bg-[#fae8ff]", "bg-[#ecfccb]",
];

/** Neighbouring groups get different colours. The group is always written too, so nobody needs the colour. */
export const groupColour = (number: number | null | undefined) => (number ? colours[(number - 1) % colours.length] : tints.empty);
