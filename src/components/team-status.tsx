import { Label } from "@/components/ui";

const states = {
  pending: { tone: "warning", text: "Pending" },
  approved: { tone: "success", text: "Approved" },
  rejected: { tone: "error", text: "Rejected" },
} as const;

export function TeamStatus({ status }: { status: keyof typeof states }) {
  return <Label tone={states[status].tone}>{states[status].text}</Label>;
}
