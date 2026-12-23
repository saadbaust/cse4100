import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { CONNECT_CALLBACK } from "@/server/services/google-login";
import { currentOrigin } from "./origin";

const NAME = "google-connect";

/** Proves that the person who comes back from Google is the one who pressed Connect. */
export async function createConnectState() {
  const state = randomBytes(32).toString("base64url");
  (await cookies()).set(NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: (await currentOrigin()).startsWith("https:"),
    maxAge: 15 * 60,
    path: CONNECT_CALLBACK,
  });
  return state;
}

/** Works once. */
export async function takeConnectState(returned: string | null) {
  const store = await cookies();
  const saved = store.get(NAME)?.value;
  store.delete({ name: NAME, path: CONNECT_CALLBACK });
  if (!saved || !returned || saved.length !== returned.length) return false;
  return timingSafeEqual(Buffer.from(saved), Buffer.from(returned));
}
