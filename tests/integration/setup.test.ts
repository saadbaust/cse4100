import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db";
import { staff, users } from "@/server/db/schema";
import { recordSignIn } from "@/server/services/accounts";
import { getGoogleCredentials } from "@/server/services/google-login";
import { takeAttempt } from "@/server/services/rate-limits";
import {
  createSetupRecoveryCode,
  finishSetup,
  getSetupState,
  recoverGoogleLogin,
  resumeSetup,
  saveSetupCredentials,
} from "@/server/services/setup";
import { useTestDatabase } from "../support/database";

const google = {
  clientId: "123456789-invented.apps.googleusercontent.com",
  clientSecret: "invented-invented-invented",
};
const origin = "https://app.example.test";
const person = (name: string) => ({ googleId: `id-${name}`, email: `${name}@example.test`, name });

let database: Awaited<ReturnType<typeof useTestDatabase>>;
let originalUrl: string;

beforeAll(async () => {
  database = await useTestDatabase();
  originalUrl = database.url;
  // Google accepts only the invented secret above.
  vi.stubGlobal("fetch", async (_url: string, init: { body: URLSearchParams }) => {
    if (init.body.get("redirect_uri") !== `${origin}/api/auth/callback/google`) {
      return Response.json({ error: "redirect_uri_mismatch" }, { status: 400 });
    }
    const good = init.body.get("client_secret")?.startsWith("invented-");
    return Response.json({ error: good ? "invalid_grant" : "invalid_client" }, { status: good ? 400 : 401 });
  });
});
afterAll(async () => database.drop());
beforeEach(async () => {
  process.env.DATABASE_URL = originalUrl;
  await getDb().execute(
    sql`TRUNCATE app_settings, google_credentials, users, staff, rate_limits, activity_log CASCADE`,
  );
});

async function begin() {
  const result = await saveSetupCredentials(google, { origin, setupToken: undefined, viewer: null });
  if (!result.ok) throw new Error(result.message);
  return result.setupToken!;
}

describe("setup", () => {
  it("does not save values that Google refuses", async () => {
    const wrong = { ...google, clientSecret: "wrong-wrong-wrong-wrong" };
    const result = await saveSetupCredentials(wrong, { origin, setupToken: undefined, viewer: null });
    expect(result.ok).toBe(false);
    expect((await getGoogleCredentials()).state).toBe("missing");
  });

  it("says when the address is missing in Google", async () => {
    const editor = { origin: "https://new.example.test", setupToken: undefined, viewer: null };
    expect(await saveSetupCredentials(google, editor)).toMatchObject({
      ok: false,
      message: expect.stringContaining("https://new.example.test/api/auth/callback/google"),
    });
  });

  it("lets only the browser that entered the Google values continue", async () => {
    const token = await begin();
    const other = { ...google, clientId: "999999999-other.apps.googleusercontent.com" };
    expect((await saveSetupCredentials(other, { origin, setupToken: "guess", viewer: null })).ok).toBe(false);
    expect(await recordSignIn(person("stranger"), undefined)).toEqual({ ok: false, reason: "setup-unfinished" });
    expect(await recordSignIn(person("stranger"), "guess")).toEqual({ ok: false, reason: "setup-unfinished" });
    expect((await recordSignIn(person("owner"), token)).ok).toBe(true);
    expect(await getSetupState()).toMatchObject({ hasSuperAdmin: true, completed: false });
  });

  it("can continue on another device with the Client Secret", async () => {
    await begin();
    expect(await resumeSetup("wrong-wrong-wrong-wrong")).toBeNull();
    const token = await resumeSetup(google.clientSecret);
    expect((await recordSignIn(person("owner"), token!)).ok).toBe(true);
  });

  it("creates one super admin when two people sign in at the same moment", async () => {
    const token = await begin();
    await Promise.all(["a", "b", "c", "d"].map((name) => recordSignIn(person(name), token)));
    expect(await getDb().select().from(staff)).toHaveLength(1);
  });

  it("closes only after a recovery code exists", async () => {
    const token = await begin();
    const owner = await recordSignIn(person("owner"), token);
    if (!owner.ok) throw new Error("sign-in failed");
    expect(await finishSetup(owner.userId)).toBe(false);
    await createSetupRecoveryCode(owner.userId);
    expect(await finishSetup(owner.userId)).toBe(true);
    expect((await getSetupState()).completed).toBe(true);
    expect(await createSetupRecoveryCode(owner.userId)).toBeNull();
    expect((await saveSetupCredentials(google, { origin, setupToken: token, viewer: null })).ok).toBe(false);
  });
});

describe("sign-in", () => {
  async function ready() {
    const token = await begin();
    await recordSignIn(person("owner"), token);
  }

  it("gives later people no admin rights", async () => {
    await ready();
    const result = await recordSignIn(person("student"), undefined);
    expect(result.ok).toBe(true);
    expect(await getDb().select().from(staff)).toHaveLength(1);
  });

  it("refuses a blocked account", async () => {
    await ready();
    await recordSignIn(person("student"), undefined);
    await getDb().update(users).set({ blockedAt: new Date() }).where(eq(users.email, "student@example.test"));
    expect(await recordSignIn(person("student"), undefined)).toEqual({ ok: false, reason: "blocked" });
  });

  it("does not give an old person's access to a new owner of the same email", async () => {
    await ready();
    const reused = { ...person("owner"), googleId: "a-different-google-account" };
    expect(await recordSignIn(reused, undefined)).toEqual({ ok: false, reason: "different-account" });
  });

  it("follows a person whose email changed", async () => {
    await ready();
    const first = await recordSignIn(person("student"), undefined);
    const second = await recordSignIn({ ...person("student"), email: "New.Name@Example.test" }, undefined);
    expect(second).toEqual(first);
    const [row] = await getDb().select().from(users).where(eq(users.googleId, "id-student"));
    expect(row?.email).toBe("new.name@example.test");
  });
});

describe("recovery after a database password change", () => {
  it("accepts the code once, saves the new values and gives a new code", async () => {
    const token = await begin();
    const owner = await recordSignIn(person("owner"), token);
    if (!owner.ok) throw new Error("sign-in failed");
    const code = (await createSetupRecoveryCode(owner.userId))!;
    await finishSetup(owner.userId);

    // The open connection stays, so only the encryption key changes here.
    process.env.DATABASE_URL = originalUrl.replace("postgres:postgres@", "postgres:changed@");
    expect((await getGoogleCredentials()).state).toBe("unreadable");
    expect((await recoverGoogleLogin("00000-00000-00000-00000-00000", google, origin)).ok).toBe(false);

    const result = await recoverGoogleLogin(code, google, origin);
    expect(result.ok && result.recoveryCode).toMatch(/-/);
    expect((await getGoogleCredentials()).state).toBe("ready");
    expect((await recoverGoogleLogin(code, google, origin)).ok).toBe(false);
  });
});

describe("takeAttempt", () => {
  it("counts attempts correctly even when they arrive together", async () => {
    const rule = { limit: 5, minutes: 30 };
    const results = await Promise.all(Array.from({ length: 12 }, () => takeAttempt("test", rule)));
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await takeAttempt("someone-else", rule)).toBe(true);
    await getDb().execute(sql`UPDATE rate_limits SET started_at = now() - interval '31 minutes'`);
    expect(await takeAttempt("test", rule)).toBe(true);
  });
});
