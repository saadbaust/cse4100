import { describe, expect, it } from "vitest";
import { decryptSecret, deriveKey, encryptSecret, UnreadableSecretError } from "@/server/crypto/vault";
import { createRecoveryCode, hashRecoveryCode } from "@/server/crypto/recovery-code";

const url = "postgres://owner:first-password@db.example.test/app?sslmode=require";

describe("vault", () => {
  it("returns the original text and never stores it readable", () => {
    const stored = encryptSecret("invented secret", "google-client", url);
    expect(stored).not.toContain("invented");
    expect(encryptSecret("invented secret", "google-client", url)).not.toBe(stored);
    expect(decryptSecret(stored, "google-client", url)).toBe("invented secret");
  });

  it("still works when only the address options change", () => {
    const stored = encryptSecret("x", "google-client", url);
    expect(decryptSecret(stored, "google-client", url.replace("?sslmode=require", ""))).toBe("x");
  });

  it("reports an unreadable secret after a password change, a wrong purpose or tampering", () => {
    const stored = encryptSecret("x", "google-client", url);
    const changed = url.replace("first-password", "second-password");
    expect(() => decryptSecret(stored, "google-client", changed)).toThrow(UnreadableSecretError);
    expect(() => decryptSecret(stored, "drive-token", url)).toThrow(UnreadableSecretError);
    const tampered = stored.slice(0, -2) + (stored.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptSecret(tampered, "google-client", url)).toThrow(UnreadableSecretError);
    expect(() => decryptSecret("nonsense", "google-client", url)).toThrow(UnreadableSecretError);
  });

  it("derives different keys for different uses", () => {
    expect(deriveKey("a", "salt", url).equals(deriveKey("b", "salt", url))).toBe(false);
  });
});

describe("recovery code", () => {
  it("is long, random and easy to type", () => {
    const code = createRecoveryCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(createRecoveryCode()).not.toBe(code);
    expect(hashRecoveryCode(` ${code.toLowerCase().replaceAll("-", " ")} `)).toBe(hashRecoveryCode(code));
    expect(hashRecoveryCode("O1L")).toBe(hashRecoveryCode("011"));
  });
});
