import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { Message } from "@/components/ui";
import { CONNECT_CALLBACK, LOGIN_CALLBACK } from "@/server/services/google-login";

function Address({ text, what }: { text: string; what: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <code className="min-w-0 rounded-lg bg-page px-3 py-2 text-sm break-all">{text}</code>
      <CopyButton text={text} what={what} />
    </div>
  );
}

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className="font-medium text-green underline underline-offset-2">
      {children}
    </a>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <ol className="list-decimal space-y-2 pl-5">{children}</ol>
    </section>
  );
}

const console_ = "https://console.cloud.google.com";

export function GoogleGuide({ origin }: { origin: string }) {
  return (
    <div className="space-y-6">
      <Message tone="info">
        A computer is easier for this step. On a phone, turn on “Desktop site” in your browser menu. Google sometimes
        changes the names of its buttons.
      </Message>

      <Part title="A. Create the project">
        <li>
          Open <External href={`${console_}/projectcreate`}>Google Cloud: New project</External> and sign in.
        </li>
        <li>Enter a project name and press <strong>Create</strong>.</li>
        <li>Wait until it is ready. Then choose the new project at the top of the page.</li>
      </Part>

      <Part title="B. Describe the app">
        <li>
          Open <External href={`${console_}/auth/overview`}>Google Auth Platform</External> and press{" "}
          <strong>Get started</strong>.
        </li>
        <li>Enter the app name that people will see, and choose your email as the support email.</li>
        <li>
          For the audience, choose <strong>External</strong>. “Internal” would stop personal Gmail accounts.
        </li>
        <li>Enter your email as the contact, accept the policy and press <strong>Create</strong>.</li>
      </Part>

      <Part title="C. Turn on Drive and Gmail">
        <li>
          Open <External href={`${console_}/apis/library/drive.googleapis.com`}>Google Drive API</External> and press{" "}
          <strong>Enable</strong>.
        </li>
        <li>
          Open <External href={`${console_}/apis/library/gmail.googleapis.com`}>Gmail API</External> and press{" "}
          <strong>Enable</strong>.
        </li>
      </Part>

      <Part title="D. Publish the app">
        <li>
          Open <External href={`${console_}/auth/audience`}>Audience</External>.
        </li>
        <li>
          Press <strong>Publish app</strong>, then <strong>Confirm</strong>. The status must say{" "}
          <strong>In production</strong>.
        </li>
        <li className="list-none">
          <Message tone="warning">
            Don&apos;t skip this. In “Testing” mode, only people on a short list can use the app, and Google ends the
            Drive and email connections after 7 days.
          </Message>
        </li>
      </Part>

      <Part title="E. Create the login client">
        <li>
          Open <External href={`${console_}/auth/clients`}>Clients</External> and press <strong>Create client</strong>.
        </li>
        <li>
          For the application type, choose <strong>Web application</strong>.
        </li>
        <li>
          Under <strong>Authorized redirect URIs</strong>, press <strong>Add URI</strong> and paste this address:
          <Address text={`${origin}${LOGIN_CALLBACK}`} what="the login address" />
        </li>
        <li>
          Press <strong>Add URI</strong> again and paste this address. Drive and email will use it later:
          <Address text={`${origin}${CONNECT_CALLBACK}`} what="the Drive and email address" />
        </li>
        <li>
          Press <strong>Create</strong>. Google shows the <strong>Client ID</strong> and <strong>Client Secret</strong>.
          Copy both now, because Google may not show the secret again.
        </li>
      </Part>
    </div>
  );
}
