import "server-only";
import { cookies } from "next/headers";
import { currentOrigin } from "./origin";

/** Marks the browser that is doing the setup. */
export const SETUP_COOKIE = "setup";

export async function readSetupCookie() {
  return (await cookies()).get(SETUP_COOKIE)?.value;
}

export async function writeSetupCookie(token: string) {
  (await cookies()).set(SETUP_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax", // The browser must send it when Google returns the person to us.
    secure: (await currentOrigin()).startsWith("https:"),
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });
}

export async function deleteSetupCookie() {
  (await cookies()).delete(SETUP_COOKIE);
}
