import type { ReactNode } from "react";
import { ActionForm } from "@/components/form";
import { Card, Label, Message } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import type { FormState } from "@/lib/form-state";

type Connection = { state: "missing" } | { state: "broken" | "ready"; email: string; connectedAt: Date };

/** What happened on Google's page. */
export function ConnectionResult({ result, name, box }: { result: string | string[] | undefined; name: string; box: string }) {
  const results: Record<string, { tone: "success" | "error"; text: string }> = {
    connected: { tone: "success", text: `${name} is connected. Now test it below.` },
    cancelled: { tone: "error", text: "Nothing was connected, because the permission was not given on Google's page." },
    expired: { tone: "error", text: "The connection took too long, or it was started in another browser. Press Connect again." },
    "not-ticked": { tone: "error", text: `The box for ${box} was not ticked on Google's page. Press Connect again and tick it.` },
    failed: { tone: "error", text: "Google did not finish the connection. Wait a minute and press Connect again." },
  };
  const message = typeof result === "string" ? results[result] : undefined;
  return message ? <Message tone={message.tone}>{message.text}</Message> : null;
}

type Props = { connection: Connection; connect: () => Promise<FormState>; submit: string; broken: string; children: ReactNode };

export function ConnectionCard({ connection, connect, submit, broken, children }: Props) {
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">1. Connect</h2>
        {connection.state === "ready" && <Label tone="success">Connected</Label>}
        {connection.state === "broken" && <Label tone="warning">Connect again</Label>}
        {connection.state === "missing" && <Label tone="neutral">Not connected</Label>}
      </div>
      {connection.state !== "missing" && (
        <p>
          <strong className="break-all">{connection.email}</strong>
          <span className="block text-muted">Since {formatDateTime(connection.connectedAt)}</span>
        </p>
      )}
      {connection.state === "broken" && <Message tone="warning">{broken}</Message>}
      {children}
      <ActionForm
        action={connect}
        submit={connection.state === "missing" ? submit : "Connect again"}
        busy="Opening Google…"
        quiet={connection.state === "ready"}
      />
    </Card>
  );
}
