import { StatusText } from "@/components/sheet";
import { Label } from "@/components/ui";
import type { Progress } from "@/lib/progress";

const states = {
  pending: { tone: "warning", text: "Pending" },
  rejected: { tone: "error", text: "Rejected" },
  approved: { tone: "success", text: "Approved" },
  emailed: { tone: "info", text: "Emailed" },
  confirmed: { tone: "success", text: "Confirmed" },
  "documents-ready": { tone: "success", text: "Documents ready" },
  collected: { tone: "success", text: "Collected" },
  declined: { tone: "error", text: "Company declined" },
} as const;

export function TeamStatus({ status }: { status: Progress }) {
  return <Label tone={states[status].tone}>{states[status].text}</Label>;
}

/** The same in a list. */
export function TeamStatusText({ status }: { status: Progress }) {
  return <StatusText tone={states[status].tone}>{states[status].text}</StatusText>;
}
