import { expect, it } from "vitest";
import { signerSchema } from "@/lib/forms";
import { isReplyLate, progressOf, stepOptions } from "@/lib/progress";

it("works out the status from the finished steps", () => {
  const at = new Date("2031-01-10T00:00:00Z");
  const none = { emailedAt: null, confirmedAt: null, declinedAt: null, documentsReadyAt: null, collectedAt: null };
  const emailed = { ...none, emailedAt: at };
  expect(progressOf("pending", emailed)).toBe("pending");
  expect(progressOf("approved", none)).toBe("approved");
  expect(progressOf("approved", emailed)).toBe("emailed");
  expect(progressOf("approved", { ...emailed, confirmedAt: at, declinedAt: at })).toBe("declined");
  expect(isReplyLate("emailed", emailed, new Date("2031-01-14T23:59:59Z"))).toBe(false);
  expect(isReplyLate("emailed", emailed, new Date("2031-01-15T00:00:00Z"))).toBe(true);
  expect(stepOptions("approved")).toEqual({ next: ["emailed"], back: null });
  expect(stepOptions("pending")).toEqual({ next: [], back: null });
});

it("cleans the names under the letter", () => {
  expect(signerSchema.parse({ name: "  Dr.   Invented  ", title: " " })).toEqual({ name: "Dr. Invented", title: null });
  expect(signerSchema.safeParse({ name: "x".repeat(121), title: "" }).success).toBe(false);
});
