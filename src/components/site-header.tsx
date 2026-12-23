import Link from "next/link";
import { SignOutButton } from "@/components/account-buttons";
import { getViewerOrNull } from "@/server/auth/viewer";
import { getAppIdentityOrDefault } from "@/server/services/settings";

export async function SiteHeader({ wide = false }: { wide?: boolean }) {
  const [{ title, department, logo }, viewer] = await Promise.all([getAppIdentityOrDefault(), getViewerOrNull()]);
  return (
    <header className="border-t-4 border-b border-t-green border-b-line bg-white">
      <div className={`flex items-center justify-between gap-3 px-4 ${wide ? "" : "mx-auto max-w-6xl"}`}>
        <Link href="/" className="inline-flex min-h-16 items-center gap-3 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- served from the database */}
          <img src={logo.url} alt="" width={logo.width} height={logo.height} className="h-10 w-auto max-w-20 object-contain" />
          <span className="leading-tight">
            <span className="block font-semibold">{title}</span>
            {department && <span className="block text-sm text-muted">{department}</span>}
          </span>
        </Link>
        {viewer && (
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-sm text-muted sm:block">{viewer.email}</span>
            <SignOutButton />
          </div>
        )}
      </div>
    </header>
  );
}
