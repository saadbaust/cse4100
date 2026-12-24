import type { ReactNode } from "react";

/** The look of every list: one thin line for each row, small and light text, and colour only in single cells. */
export function Sheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative max-h-[75vh] overflow-auto rounded-[10px] border border-line bg-white">
      <table className="w-full border-separate border-spacing-0 text-left text-[12.5px]/[18px] [&_tbody_tr:last-child>*]:border-b-0 [&_td]:border-r [&_td]:border-b [&_td]:border-cell [&_td]:px-[7px] [&_td]:py-[5px] [&_td:last-child]:border-r-0 [&_th:last-child]:border-r-0 [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-1 [&_thead_th]:border-r [&_thead_th]:border-b [&_thead_th]:border-line [&_thead_th]:bg-head [&_thead_th]:px-[7px] [&_thead_th]:py-1.5 [&_thead_th]:text-[11.5px] [&_thead_th]:font-medium [&_thead_th]:whitespace-nowrap [&_thead_th]:text-muted">
        {children}
      </table>
    </div>
  );
}

/** A green line above the rows that belong together, such as "Group 01  4 students". */
export function SheetBand({ columns, title, children }: { columns: number; title: string; children?: ReactNode }) {
  return (
    <tr>
      <th scope="colgroup" colSpan={columns} className="border-b border-cell bg-band px-2 py-[5px] text-left text-xs font-normal">
        {/* Stays in sight when a wide list is scrolled to the side. */}
        <span className="sticky left-2">
          <span className="mr-2 font-medium text-green">{title}</span>
          <span className="text-muted">{children}</span>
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
        <td colSpan={columns} className="border-t border-b-0! bg-head text-right font-medium">
          <span className="sticky right-2">{children}</span>
        </td>
      </tr>
    </tfoot>
  );
}

type Tint = keyof typeof tints;
/** Colours for single cells. */
export const tints = { blue: "bg-[#e8f4fd]", green: "bg-[#e3f8ec]", amber: "bg-[#fef3e2]", red: "bg-[#fdeceb]" };

type BarProps = { items: { label: string; value: ReactNode; strong?: boolean }[]; legend?: { tint: Tint; label: string }[] };

/** The numbers above a list in one line, with the meaning of the colours. */
export function SheetBar({ items, legend = [] }: BarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[10px] border border-line bg-white px-3.5 py-2 text-[12.5px]/[18px]">
      <dl className="flex flex-wrap gap-x-6 gap-y-1">
        {items.map(({ label, value, strong }) => (
          <div key={label} className="flex gap-1.5">
            <dt className="text-muted">{label}</dt>
            <dd className={`font-medium ${strong ? "text-green" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {legend.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Colours">
          {legend.map(({ tint, label }) => (
            <li key={label} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-3 w-4 rounded-xs border border-line ${tints[tint]}`} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** For the serial number at the start of a row. */
export const serialCell = "w-8 text-center text-muted";
/** For IDs and phone numbers. All digits are equally wide, so they stand below each other. */
export const codeText = "tabular-nums whitespace-nowrap";
/** For short words and numbers. */
export const centerCell = "text-center whitespace-nowrap";

const statusColours = { success: "text-green", warning: "text-warning", error: "text-error", info: "text-info", neutral: "text-muted" };

/** A status in a list is a coloured word and not a label with a background. */
export function StatusText({ tone, children }: { tone: keyof typeof statusColours; children: ReactNode }) {
  return <span className={`block whitespace-nowrap ${statusColours[tone]}`}>{children}</span>;
}

/** Names stay in one line. Only an extremely long one is cut, and it can be read by pointing at it. */
export function OneLine({ children, className = "max-w-72" }: { children: string | null | undefined; className?: string }) {
  return (
    <span className={`block truncate ${className}`} title={children ?? undefined}>
      {children}
    </span>
  );
}

export const sheetLink = "inline-flex min-h-11 items-center gap-1.5 text-green hover:underline underline-offset-2 sm:min-h-0";

const colours = [
  "bg-[#e8f4fd]", "bg-[#e3f8ec]", "bg-[#fef3e2]", "bg-[#fdeef5]", "bg-[#f1effd]",
  "bg-[#e0f7f4]", "bg-[#fdf6d8]", "bg-[#e6eefc]", "bg-[#f9edfd]", "bg-[#f0f8dc]",
];

/** Neighbouring groups get different colours. The group is always written too, so nobody needs the colour. */
export const groupColour = (number: number | null | undefined) => (number ? colours[(number - 1) % colours.length] : undefined);
