import Link from "next/link";
import { redirect } from "next/navigation";
import { GoogleSignInButton } from "@/components/account-buttons";
import { Label, Message } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { getViewer } from "@/server/auth/viewer";
import { getPublicSemester } from "@/server/services/semesters";
import { getAppIdentity } from "@/server/services/settings";
import { getSetupState } from "@/server/services/setup";

async function SignInArea() {
  const setup = await getSetupState();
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
  // People who are signed in go straight to their own part.
  if (await getViewer()) redirect("/continue");
  const [{ title, department, banner }, semester] = await Promise.all([getAppIdentity(), getPublicSemester()]);
  const dates = [
    semester?.opensAt && `Opens: ${formatDateTime(semester.opensAt)}`,
    semester?.closesAt && `Closes: ${formatDateTime(semester.closesAt)}`,
  ].filter(Boolean);
  return (
    <section className="mx-auto max-w-xl overflow-hidden rounded-xl border border-line bg-white shadow-sm sm:my-6">
      {/* eslint-disable-next-line @next/next/no-img-element -- served from the database */}
      <img src={banner.url} alt="" width={banner.width} height={banner.height} fetchPriority="high" className="aspect-video w-full object-cover" />
      <div className="space-y-7 px-5 py-6 text-center sm:px-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {department && <p className="mt-1 text-base text-muted">{department}</p>}
        </div>
        <div className="space-y-1 rounded-lg bg-page px-4 py-3">
          <p className="flex flex-wrap items-center justify-center gap-2">
            {semester && <strong className="font-semibold">{semester.name}</strong>}
            <Label tone={semester?.registration.open ? "success" : "neutral"}>{semester?.registration.label ?? "Registration is closed"}</Label>
          </p>
          {dates.length > 0 && <p className="text-muted">{dates.join(" · ")}</p>}
        </div>
        <SignInArea />
        <p className="text-xs text-muted">Only the team leader signs in for a team. Course teachers use their official Google account.</p>
      </div>
    </section>
  );
}
