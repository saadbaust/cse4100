import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, Card } from "@/components/ui";

export const metadata: Metadata = { title: "Sign-in problem" };

const reasons: Record<string, string> = {
  blocked: "This Google account can't use the app. Please talk to your course teacher.",
  "different-account":
    "This email address is already saved with a different Google account. Please ask the super admin for help.",
  "setup-unfinished":
    "The app is not ready yet. If you are setting it up, open the setup page in the browser where you started.",
  "no-verified-email": "Google has not confirmed the email address of this account. Please use another account.",
};

type Props = { searchParams: Promise<{ reason?: string | string[] }> };

export default async function SignInProblemPage({ searchParams }: Props) {
  const { reason } = await searchParams;
  const known = typeof reason === "string" && Object.hasOwn(reasons, reason) ? reasons[reason] : undefined;
  return (
    <Card className="mx-auto max-w-lg text-center">
      <h1 className="text-xl font-semibold">You are not signed in</h1>
      <p className="mt-2 mb-5 text-muted">
        {known ?? "Google sign-in was cancelled or did not finish. Please try again."}
      </p>
      <Link href="/" className={buttonClass}>
        Go to the home page
      </Link>
    </Card>
  );
}
