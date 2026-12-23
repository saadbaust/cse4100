import { NextResponse, type NextRequest } from "next/server";
import { databaseState } from "@/lib/environment";

function contentSecurityPolicy(nonce: string) {
  const development = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(btoa(crypto.randomUUID()));
  const headers = new Headers(request.headers);
  // Next.js reads the nonce from this header and adds it to its own scripts.
  headers.set("Content-Security-Policy", policy);

  const connected = databaseState(process.env) === "available";
  const onHelpPage = request.nextUrl.pathname === "/not-connected";

  let response: NextResponse;
  if (!connected && !onHelpPage) {
    response = NextResponse.rewrite(new URL("/not-connected", request.url), { request: { headers } });
  } else if (connected && onHelpPage) {
    response = NextResponse.redirect(new URL("/", request.url));
  } else {
    response = NextResponse.next({ request: { headers } });
  }
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|placeholder/).*)"],
};
