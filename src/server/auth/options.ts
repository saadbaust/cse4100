import "server-only";
import { cookies } from "next/headers";
import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { z } from "zod";
import { deriveKey } from "@/server/crypto/vault";
import { findUserIdByGoogleId, recordSignIn } from "@/server/services/accounts";
import { getGoogleCredentials } from "@/server/services/google-login";
import { getSessionSecret } from "@/server/services/setup";
import { SETUP_COOKIE } from "./setup-cookie";

// Vercel sets the host header itself. This gives other hosts the same behaviour.
process.env.AUTH_TRUST_HOST ??= "1";

const googleProfile = z.object({
  sub: z.string().min(1),
  email: z.email(),
  email_verified: z.literal(true),
  name: z.string().trim().min(1).max(200).optional(),
});

/** The part needed to read a login cookie. */
export async function sessionOptions(): Promise<NextAuthOptions> {
  return {
    providers: [],
    // Made from the database password too, so a stolen backup can't sign cookies.
    secret: deriveKey("login-cookie", await getSessionSecret()).toString("base64url"),
    session: { strategy: "jwt", maxAge: 14 * 24 * 60 * 60 },
    pages: { signIn: "/sign-in-problem", error: "/sign-in-problem" },
    // The default logger prints whole error objects, which can hold tokens.
    logger: {
      error: (code) => console.error("Sign-in error:", code),
      warn: () => undefined,
      debug: () => undefined,
    },
    callbacks: {
      async signIn({ profile }) {
        const person = googleProfile.safeParse(profile);
        if (!person.success) return "/sign-in-problem?reason=no-verified-email";
        const { sub, email, name } = person.data;
        const setupToken = (await cookies()).get(SETUP_COOKIE)?.value;
        const result = await recordSignIn({ googleId: sub, email, name: name ?? email }, setupToken);
        return result.ok || `/sign-in-problem?reason=${result.reason}`;
      },
      // The cookie holds only our own ID. Roles are read from the database each time.
      async jwt({ token, account }) {
        if (!account) return token;
        return { userId: await findUserIdByGoogleId(account.providerAccountId) };
      },
      session: ({ session, token }) => ({ expires: session.expires, userId: token.userId }),
    },
  };
}

/** Everything needed to sign in, or null when the Google values are missing or unreadable. */
export async function signInOptions(): Promise<NextAuthOptions | null> {
  const google = await getGoogleCredentials();
  if (google.state !== "ready") return null;
  return {
    ...(await sessionOptions()),
    providers: [
      GoogleProvider({
        clientId: google.clientId,
        clientSecret: google.clientSecret,
        // Many people here have a personal and a university account.
        authorization: { params: { scope: "openid email profile", prompt: "select_account" } },
      }),
    ],
  };
}
