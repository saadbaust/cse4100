import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { getAppIdentityOrDefault } from "@/server/services/settings";
import "./globals.css";

// Every page is rendered per request: the security policy needs a fresh nonce.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { title } = await getAppIdentityOrDefault();
  return {
    title: { default: title, template: `%s | ${title}` },
    icons: { icon: "/placeholder/logo.svg" },
    robots: { index: false },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-10 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
