import Link from "next/link";
import { GoogleSignInButton } from "@/components/account-buttons";
import { buttonClass, Card, Label, linkClass, Message } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { getViewer } from "@/server/auth/viewer";
import { getPublicSemester } from "@/server/services/semesters";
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
  const [{ title, banner }, semester] = await Promise.all([getAppIdentity(), getPublicSemester()]);
  return (
    <div className="space-y-8">
      <Card className="mx-auto max-w-md overflow-hidden p-0!">
        {/* eslint-disable-next-line @next/next/no-img-element -- served from the database */}
        <img src={banner.url} alt="" width={banner.width} height={banner.height} className="h-auto w-full" />
        <div className="space-y-4 p-5 text-center sm:p-6">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <div className="space-y-2">
            {semester && <p className="font-medium">{semester.name}</p>}
            <Label tone={semester?.registration.open ? "success" : "neutral"}>
              {semester?.registration.label ?? "Registration is closed"}
            </Label>
            {semester?.registration.open && semester.closesAt && semester.closesAt > new Date() && (
              <p className="text-muted">Closes on {formatDateTime(semester.closesAt)}</p>
            )}
          </div>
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
          {semester?.teachers.length ? (
            <ul className="mt-3 space-y-4">
              {semester.teachers.map((teacher) => (
                <li key={teacher.email}>
                  <p className="font-medium">{teacher.name}</p>
                  {teacher.designation && <p className="text-muted">{teacher.designation}</p>}
                  <a href={`mailto:${teacher.email}`} className={`${linkClass} break-all`}>
                    {teacher.email}
                  </a>
                  {teacher.phone && (
                    <p>
                      <a href={`tel:${teacher.phone.replace(/[^+\d]/g, "")}`} className={linkClass}>
                        {teacher.phone}
                      </a>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-muted">Contact details will appear here when a semester starts.</p>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Important dates</h2>
          {semester?.dates.length ? (
            <dl className="mt-3 space-y-3">
              {semester.dates.map(({ label, at }) => (
                <div key={`${label} ${at.toISOString()}`}>
                  <dt className="font-medium">{label}</dt>
                  <dd className="text-muted">{formatDateTime(at)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-1 text-muted">Dates will appear here when a semester starts.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
