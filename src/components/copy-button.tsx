"use client";

import { useState } from "react";
import { quietButtonClass } from "@/components/ui";

export function CopyButton({ text, what }: { text: string; what: string }) {
  const [result, setResult] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      className={quietButtonClass}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setResult("copied"),
          () => setResult("failed"),
        )
      }
    >
      <span aria-live="polite">
        {result === "copied" ? "Copied" : result === "failed" ? "Select the text and copy it" : "Copy"}
      </span>
      <span className="sr-only">&nbsp;{what}</span>
    </button>
  );
}
