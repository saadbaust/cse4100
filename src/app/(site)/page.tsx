import Link from "next/link";
import { GoogleSignInButton } from "@/components/account-buttons";
import { buttonClass, Card, Label, Message } from "@/components/ui";
import { getViewer } from "@/server/auth/viewer";
import { getAppIdentity } from "@/server/services/settings";
import { getSetupState } from "@/server/services/setup";

const steps = [
  { title: "Sign in and register", text: "The team leader signs in with Google and enters the team and company." },
  { title: "Wait for approval", text: "A course teacher checks the team and contacts the company." },
  { title: "Attend and upload", text: "The leader collects the forms, then uploads photos and documents." },
];

async function SignInArea() {
  const [setup, viewer] = await Promise.all([getSetupState(), getViewer()]);
  if (viewer) {
    return (
      <Link href="/continue" className={`${buttonClass} w-full max-w-xs`}>
        Continue
      </Link>
    );
  }
  if (!setup.hasSuperAdmin) {
    return (
      <Message tone="info">
        This site is being set up. Sign-in is not available yet.{" "}
        <Link href="/setup" className="font-medium underline underline-offset-2">
          Open setup
        </Link>
      </Message>
    );
  }
  if (setup.google !== "ready") {
    return (
      <Message tone="warning">
        Sign-in needs a repair by the super admin.{" "}
        <Link href="/recover" className="font-medium underline underline-offset-2">
          Repair Google login
        </Link>
      </Message>
    );
  }
  return <GoogleSignInButton />;
}

export default async function HomePage() {
  const { title } = await getAppIdentity();
  return (
    <div className="space-y-8">
      <Card className="mx-auto max-w-md overflow-hidden p-0!">
        {/* eslint-disable-next-line @next/next/no-img-element -- served from the database later */}
        <img src="/placeholder/banner.svg" alt="" width={960} height={240} className="h-auto w-full" />
        <div className="space-y-4 p-5 text-center sm:p-6">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <Label tone="neutral">Registration is closed</Label>
          <SignInArea />
        </div>
      </Card>

      <section aria-labelledby="how">
        <h2 id="how" className="mb-3 text-lg font-semibold">
          How it works
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-xl border border-line bg-white p-5">
              <h3 className="font-semibold">
                <span className="mr-2 inline-grid size-7 place-items-center rounded-full bg-green-light text-sm text-green-dark">
                  {index + 1}
                </span>
                {step.title}
              </h3>
              <p className="mt-2 text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Course teachers</h2>
          <p className="mt-1 text-muted">Contact details will appear here when a semester starts.</p>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Important dates</h2>
          <p className="mt-1 text-muted">Dates will appear here when a semester starts.</p>
        </Card>
      </div>
    </div>
  );
}
