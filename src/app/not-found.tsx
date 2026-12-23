import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonClass, Card } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="px-4 py-10">
        <Card className="mx-auto max-w-lg text-center">
          <h1 className="text-xl font-semibold">Page not found</h1>
          <p className="mt-2 mb-5 text-muted">The address may be wrong, or you may not have access.</p>
          <Link href="/" className={buttonClass}>
            Go to the home page
          </Link>
        </Card>
      </main>
      <SiteFooter />
    </>
  );
}
