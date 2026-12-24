import Link from "next/link";
import { SignOutButton } from "@/components/account-buttons";
import { Label } from "@/components/ui";
import type { Viewer } from "@/server/services/accounts";
import { getViewerOrNull } from "@/server/auth/viewer";
import { ViewBar } from "@/components/view-bar";
import { getAppIdentityOrDefault } from "@/server/services/settings";

const navClass = "inline-flex min-h-11 items-center rounded-md px-2 text-slate-700 hover:bg-slate-100 sm:min-h-7";

function RoleLabel({ viewer }: { viewer: Viewer }) {
  if (viewer.isSuperAdmin) return <Label tone="gold">Super admin</Label>;
  return <Label tone={viewer.isAdmin ? "success" : "info"}>{viewer.isAdmin ? "Admin" : "Course teacher"}</Label>;
}

export async function SiteHeader() {
  const [{ title, department, logo }, viewer] = await Promise.all([getAppIdentityOrDefault(), getViewerOrNull()]);
  return (
    <>
    <header className="border-t-4 border-b border-t-green border-b-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4">
        <Link href="/" className="inline-flex min-h-15 items-center gap-2.5 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- served from the database */}
          <img src={logo.url} alt="" width={logo.width} height={logo.height} className="h-10 w-auto max-w-20 object-contain" />
          <span className="leading-tight">
            <span className="block text-lg/6 font-bold text-green-dark">{title}</span>
            {department && <span className="block text-xs text-muted">{department}</span>}
          </span>
        </Link>
        {viewer && (
          <div className="flex flex-wrap items-center gap-x-2 pb-1 sm:pb-0">
            {viewer.isStaff && (
              <nav aria-label="Main" className="-ml-2 flex gap-2 sm:ml-0">
                <Link href="/admin" className={navClass}>
                  Semesters
                </Link>
                {viewer.isAdmin && (
                  <Link href="/admin/semesters" className={navClass}>
                    Admin settings
                  </Link>
                )}
              </nav>
            )}
            <span className="-ml-2 flex items-center gap-2 border-line text-muted sm:ml-0 sm:mr-1 sm:border-l sm:pl-2">
              {viewer.isStaff ? (
                <Link href="/admin/contact" className={navClass}>
                  {viewer.name}
                  <span className="sr-only">&nbsp;(my details)</span>
                </Link>
              ) : (
                <span className="max-w-48 truncate">{viewer.name}</span>
              )}
              {viewer.isStaff && <RoleLabel viewer={viewer} />}
            </span>
            <SignOutButton />
          </div>
        )}
      </div>
    </header>
    {viewer?.view && <ViewBar view={viewer.view} />}
    </>
  );
}
