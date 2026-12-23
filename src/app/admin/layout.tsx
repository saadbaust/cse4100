import { AdminMenu } from "@/components/admin-menu";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getViewerOrNull } from "@/server/auth/viewer";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewerOrNull();
  return (
    <>
      <SiteHeader wide />
      <div className="flex grow flex-col md:flex-row">
        <AdminMenu isSuperAdmin={viewer?.isSuperAdmin === true} />
        <main id="main" className="min-w-0 grow px-4 py-6 md:px-8">
          <div className="mx-auto max-w-5xl">{children}</div>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
