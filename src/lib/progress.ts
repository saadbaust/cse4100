/** The steps with a company that a teacher marks by hand, in their order. */
export const STEPS = ["emailed", "confirmed", "documents-ready", "collected", "declined"] as const;
export type Step = (typeof STEPS)[number];

export type StepTimes = {
  emailedAt: Date | null;
  confirmedAt: Date | null;
  declinedAt: Date | null;
  documentsReadyAt: Date | null;
  collectedAt: Date | null;
};

export type Progress = "pending" | "rejected" | "approved" | "emailed" | "confirmed" | "documents-ready" | "collected" | "declined";

/** The status is worked out from the finished steps, so the two can't disagree. */
export function progressOf(status: "pending" | "approved" | "rejected", steps: StepTimes): Progress {
  if (status !== "approved") return status;
  if (steps.declinedAt) return "declined";
  if (steps.collectedAt) return "collected";
  if (steps.documentsReadyAt) return "documents-ready";
  if (steps.confirmedAt) return "confirmed";
  return steps.emailedAt ? "emailed" : "approved";
}

const REPLY_DAYS = 5;
export const replyDueBefore = (now = new Date()) => new Date(now.getTime() - REPLY_DAYS * 24 * 60 * 60 * 1000);

/** The company has not answered for five days. */
export const isReplyLate = (progress: Progress, { emailedAt }: StepTimes, now?: Date) =>
  progress === "emailed" && emailedAt !== null && emailedAt <= replyDueBefore(now);

/** What a teacher can do next, and which step can be taken back. */
export function stepOptions(progress: Progress): { next: Step[]; back: Step | null } {
  switch (progress) {
    case "approved":
      return { next: ["emailed"], back: null };
    case "emailed":
      return { next: ["confirmed", "declined"], back: "emailed" };
    case "confirmed":
      return { next: ["documents-ready", "declined"], back: "confirmed" };
    case "documents-ready":
      return { next: ["collected", "declined"], back: "documents-ready" };
    case "collected":
      return { next: ["declined"], back: "collected" };
    case "declined":
      return { next: [], back: "declined" };
    default:
      return { next: [], back: null };
  }
}
