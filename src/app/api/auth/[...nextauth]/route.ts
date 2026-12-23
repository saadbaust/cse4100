import type { NextRequest } from "next/server";
import NextAuth from "next-auth";
import { databaseState } from "@/lib/environment";
import { sessionOptions, signInOptions } from "@/server/auth/options";

async function handler(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  if (databaseState(process.env) !== "available") {
    return Response.json({ message: "Sign-in is not available here." }, { status: 503 });
  }
  // Signing out must work even when the Google values can't be read.
  return NextAuth(request, context, (await signInOptions()) ?? (await sessionOptions()));
}

export { handler as GET, handler as POST };
