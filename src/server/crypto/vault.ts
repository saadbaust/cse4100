import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/** The database password changed since the value was saved, or the value is damaged. */
export class UnreadableSecretError extends Error {
  constructor() {
    super("A saved secret can't be read with the current database password.");
    this.name = "UnreadableSecretError";
  }
}

/**
 * The key comes from the user name and password inside DATABASE_URL, so a
 * harmless change such as an added option does not lock anything out.
 */
export function deriveKey(purpose: string, salt: string, databaseUrl = process.env.DATABASE_URL ?? "") {
  const { username, password } = new URL(databaseUrl);
  if (!password) throw new Error("The database address has no password, so secrets can't be protected.");
  return Buffer.from(hkdfSync("sha256", `${username}:${password}`, salt, purpose, 32));
}

export function encryptSecret(text: string, purpose: string, databaseUrl?: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(purpose, salt.toString("base64url"), databaseUrl), iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", ...[salt, iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url"))].join(".");
}

export function decryptSecret(stored: string, purpose: string, databaseUrl?: string) {
  const [version, salt, iv, tag, encrypted] = stored.split(".");
  try {
    if (version !== "v1" || !salt || !iv || !tag || encrypted === undefined) throw new Error("Unknown format");
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(purpose, salt, databaseUrl), Buffer.from(iv, "base64url"), {
      authTagLength: 16,
    });
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new UnreadableSecretError();
  }
}
