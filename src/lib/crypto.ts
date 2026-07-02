import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";

// ---------------------------------------------------------------------------
// Encrypts OAuth access tokens before they're written to Postgres.
//
// Storing a Meta access token in plaintext means a database dump or a read
// replica misconfiguration leaks live write access to a customer's ad
// account, not just their analytics data. AES-256-GCM with a random IV per
// value keeps tokens unreadable at rest even if the row leaks; only a
// process holding TOKEN_ENCRYPTION_KEY can decrypt them.
//
// Falls back to a fixed dev-only key if TOKEN_ENCRYPTION_KEY isn't set, so
// local development and the demo path still work — but this MUST be set in
// any real deployment. Encrypted values are prefixed so the app can detect
// and skip re-encrypting legacy plaintext values during a migration.
// ---------------------------------------------------------------------------

const ALGO = "aes-256-gcm";
const PREFIX = "enc:v1:";

function getKey(): Buffer {
  const secret = process.env.TOKEN_ENCRYPTION_KEY ?? "dev-only-insecure-key-do-not-use-in-prod";
  if (!process.env.TOKEN_ENCRYPTION_KEY && process.env.NODE_ENV === "production") {
    console.error(
      "[crypto] TOKEN_ENCRYPTION_KEY is not set in production. OAuth tokens will be encrypted with a " +
        "well-known development key, which provides no real protection. Set TOKEN_ENCRYPTION_KEY before " +
        "storing any real credentials."
    );
  }
  return scryptSync(secret, "adintel-token-salt", 32);
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(stored: string | null): string | null {
  if (!stored) return null;
  if (!stored.startsWith(PREFIX)) return stored; // legacy/plaintext value — safe passthrough during migration

  const [ivB64, tagB64, dataB64] = stored.slice(PREFIX.length).split(":");
  if (!ivB64 || !tagB64 || !dataB64) return null;

  try {
    const decipher = createDecipheriv(ALGO, getKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (err) {
    console.error("[crypto] Failed to decrypt stored secret:", err);
    return null;
  }
}
