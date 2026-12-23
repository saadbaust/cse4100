"use client";

import { buttonClass, Card } from "@/components/ui";

export function ErrorMessage({ retry }: { retry: () => void }) {
  return (
    <Card className="mx-auto max-w-lg text-center">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="mt-2 mb-5 text-muted">
        The app could not load this page. Your saved data is safe. Please wait a moment and try again.
      </p>
      <button type="button" onClick={retry} className={buttonClass}>
        Try again
      </button>
    </Card>
  );
}
