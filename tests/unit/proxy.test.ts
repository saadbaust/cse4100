import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

afterEach(() => vi.unstubAllEnvs());

function visit(url: string) {
  return proxy(new NextRequest(url, { headers: { host: new URL(url).host } }));
}

describe("production address", () => {
  it("moves visitors from other vercel.app addresses to the main one", () => {
    vi.stubEnv("DATABASE_URL", "postgres://a:b@c/d");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "app.vercel.app");
    expect(visit("https://app-abc123.vercel.app/setup?x=1").headers.get("location")).toBe(
      "https://app.vercel.app/setup?x=1",
    );
    expect(visit("https://app.vercel.app/setup").headers.get("location")).toBeNull();
    // A custom domain is never redirected, so it can't loop with Vercel's own redirects.
    expect(visit("https://www.example.test/setup").headers.get("location")).toBeNull();
  });
});
