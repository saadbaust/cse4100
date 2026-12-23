import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { connectAddress, type Purpose } from "@/server/services/google-connections";
import { CONNECT_CALLBACK, getGoogleCredentials, testGoogleValues } from "@/server/services/google-login";
import { currentOrigin } from "./origin";

const NAME = "google-connect";

/** Proves that the person who comes back from Google is the one who pressed Connect, and remembers for what. */
async function createConnectState(purpose: Purpose) {
  const state = `${purpose}.${randomBytes(32).toString("base64url")}`;
  (await cookies()).set(NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: (await currentOrigin()).startsWith("https:"),
    maxAge: 15 * 60,
    path: CONNECT_CALLBACK,
  });
  return state;
}

/** Works once. Returns what is being connected. */
export async function takeConnectState(returned: string | null): Promise<Purpose | null> {
  const store = await cookies();
  const saved = store.get(NAME)?.value;
  store.delete({ name: NAME, path: CONNECT_CALLBACK });
  if (!saved || !returned || saved.length !== returned.length) return null;
  if (!timingSafeEqual(Buffer.from(saved), Buffer.from(returned))) return null;
  return saved.startsWith("email.") ? "email" : "drive";
}

/** Sends the super admin to Google's permission page. */
export async function openGoogle(purpose: Purpose): Promise<FormState> {
  const [origin, google] = await Promise.all([currentOrigin(), getGoogleCredentials()]);
  if (google.state !== "ready") return { error: "Save the Google login values first." };
  // Google would show its own error page. This explains the problem here instead.
  const problem = await testGoogleValues(google, origin, CONNECT_CALLBACK);
  if (problem) return { error: problem };
  redirect(await connectAddress(purpose, origin, await createConnectState(purpose)));
}
