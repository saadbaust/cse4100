"use client";

import { ErrorMessage } from "@/components/error-message";
import "./globals.css";

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="p-6">
        <title>Something went wrong</title>
        <main>
          <ErrorMessage retry={retry} />
        </main>
      </body>
    </html>
  );
}
