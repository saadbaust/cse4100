"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

const semesterPages = ["Teams", "Students", "Companies", "Presentations", "Notices", "Settings"];
const generalPages = [
  { label: "Semesters", href: "/admin" },
  { label: "App settings", href: "/admin/settings" },
  { label: "Activity log", href: "/admin/activity" },
];

export function AdminMenu() {
  const pathname = usePathname();
  const { semester } = useParams<{ semester?: string }>();
  const links = semester
    ? [
        ...semesterPages.map((label) => ({ label, href: `/admin/s/${semester}/${label.toLowerCase()}` })),
        { label: "All semesters", href: "/admin" },
      ]
    : generalPages;

  return (
    <nav aria-label="Admin" className="overflow-x-auto border-b border-line bg-white md:w-56 md:shrink-0 md:border-r md:border-b-0">
      <ul className="flex gap-1 p-2 md:sticky md:top-0 md:flex-col md:p-4">
        {links.map(({ label, href }) => {
          const current = href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className="flex min-h-11 items-center rounded-lg px-3 whitespace-nowrap text-muted -outline-offset-2! hover:bg-page aria-[current=page]:bg-green-light aria-[current=page]:font-medium aria-[current=page]:text-green-dark"
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
