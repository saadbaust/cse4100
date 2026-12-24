import { GeistMono } from "geist/font/mono";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className={`${GeistMono.variable} mx-auto w-full max-w-7xl px-4 py-6`}>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
