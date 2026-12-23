import { ActionForm } from "@/components/form";
import { Card, Message } from "@/components/ui";
import { settle } from "../actions";

/** Google did not answer, so a person has to look. */
export function UnclearEmail({ semesterId, email }: { semesterId: string; email: { id: string; needsAnswer: boolean } }) {
  if (!email.needsAnswer) return <Message tone="info">This email is being sent. Reload the page in a minute.</Message>;
  return (
    <Card className="space-y-4">
      <Message tone="warning">
        It is not clear if the last email was sent, because Google did not answer. Look in the Sent folder of the email account, then choose:
      </Message>
      <div className="flex flex-col gap-3 sm:flex-row">
        <ActionForm action={settle.bind(null, semesterId, email.id, true)} submit="It was sent" quiet />
        <ActionForm action={settle.bind(null, semesterId, email.id, false)} submit="It was not sent" quiet />
      </div>
    </Card>
  );
}
