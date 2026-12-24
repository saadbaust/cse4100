import { Message } from "@/components/ui";

/** The banner for leaders. */
export function FullCompanies({ names, registered }: { names: string[]; /** The team of this leader is not affected. */ registered?: boolean }) {
  if (names.length === 0) return null;
  return (
    <Message tone="error">
      <strong>{names.length === 1 ? "This company is full. You can't apply there:" : "These companies are full. You can't apply there:"}</strong>{" "}
      <span className="wrap-anywhere">{names.join(", ")}.</span>
      {registered && <span className="block">Your own registration stays as it is.</span>}
    </Message>
  );
}
