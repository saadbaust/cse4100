import Link from "next/link";
import { getAppIdentityOrDefault } from "@/server/services/settings";

export async function SiteHeader({ wide = false }: { wide?: boolean }) {
  const { title, department } = await getAppIdentityOrDefault();
  return (
    <header className="border-t-4 border-b border-t-green border-b-line bg-white">
      <div className={wide ? "px-4" : "mx-auto max-w-6xl px-4"}>
        <Link href="/" className="inline-flex min-h-16 items-center gap-3 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- served from the database later */}
          <img src="/placeholder/logo.svg" alt="" width={40} height={40} className="size-10" />
          <span className="leading-tight">
            <span className="block font-semibold">{title}</span>
            {department && <span className="block text-sm text-muted">{department}</span>}
          </span>
        </Link>
      </div>
    </header>
  );
}
