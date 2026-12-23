"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type Tab = { label: string; href: string; exact?: boolean };

const looks = {
  main: {
    list: "bg-slate/50",
    tab: "sm:min-w-24 text-muted hover:text-ink aria-[current=page]:bg-green aria-[current=page]:text-white",
  },
  sub: {
    list: "border border-green-light bg-green-tint",
    tab: "border border-transparent text-green-dark hover:text-ink aria-[current=page]:border-green aria-[current=page]:bg-white aria-[current=page]:text-green",
  },
};

/** One row of pages. On a phone it scrolls, and the current page is moved into view. */
export function Tabs({ label, tabs, look = "main" }: { label: string; tabs: Tab[]; look?: keyof typeof looks }) {
  const pathname = usePathname();
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const current = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (row.current && current) row.current.scrollLeft = current.offsetLeft - (row.current.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  const matches = tabs.filter(({ href, exact }) => pathname === href || (!exact && pathname.startsWith(`${href}/`)));
  // The longest address wins, so a page below another one does not mark both.
  const current = matches.sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav ref={row} aria-label={label} className="relative w-fit max-w-full overflow-x-auto">
      <ul className={`flex w-max gap-1 rounded-lg p-1 ${looks[look].list}`}>
        {tabs.map(({ label: text, href }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={href === current ? "page" : undefined}
              className={`flex min-h-10 items-center justify-center rounded-md px-2 font-semibold whitespace-nowrap -outline-offset-2! sm:min-h-8.5 sm:px-4 ${looks[look].tab}`}
            >
              {text}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
