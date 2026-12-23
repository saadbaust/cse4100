import "server-only";
import { headers } from "next/headers";

/** The address in use, such as https://example.com. The proxy has already moved people to the main address. */
export async function currentOrigin() {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost";
  const protocol = list.get("x-forwarded-proto")?.split(",")[0] === "https" ? "https" : "http";
  return `${protocol}://${host}`;
}

/** Vercel overwrites this header, so visitors can't choose their own value there. */
export async function clientAddress() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
