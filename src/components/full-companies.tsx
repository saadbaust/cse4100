import { Message } from "@/components/ui";

/** The banner for leaders. */
export function FullCompanies({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <Message tone="error">
      <strong className="block">{names.length === 1 ? "This company is full. You can't apply there:" : "These companies are full. You can't apply there:"}</strong>
      <ul className="mt-1 list-disc pl-5 wrap-anywhere">
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </Message>
  );
}
