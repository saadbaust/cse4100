import { describe, expect, it } from "vitest";
import { databaseState } from "@/lib/environment";

const url = "postgres://user:pass@db.example.test/app";

describe("databaseState", () => {
  it("is available locally and in production when the address is set", () => {
    expect(databaseState({ DATABASE_URL: url })).toBe("available");
    expect(databaseState({ DATABASE_URL: url, VERCEL_ENV: "production" })).toBe("available");
  });

  it("is missing when the address is absent or blank", () => {
    expect(databaseState({})).toBe("missing");
    expect(databaseState({ DATABASE_URL: "  " })).toBe("missing");
  });

  it("is blocked on a preview deployment even when it receives the production address", () => {
    expect(databaseState({ DATABASE_URL: url, VERCEL_ENV: "preview" })).toBe("preview");
    expect(databaseState({ VERCEL_ENV: "preview" })).toBe("preview");
  });
});
