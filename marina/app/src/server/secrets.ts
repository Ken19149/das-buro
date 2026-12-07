// Encryption of secrets stored in the database (authenticator app secrets, API
// keys): AES-256-GCM with a key derived from JWT_SECRET. A database backup is
// therefore useless for these values without the server's .env, and a new
// JWT_SECRET means the keys must be entered again and staff set up the app again.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "crypto";
import { config } from "wasp/server";

function key(purpose: string) {
  const secret =
    process.env.JWT_SECRET ?? (config.isDevelopment ? "DEVJWTSECRET" : null);
  if (!secret) throw new Error("JWT_SECRET is not set");
  return createHash("sha256").update(`${purpose}:${secret}`).digest();
}

export function seal(plain: string, purpose: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(purpose), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

/** Throws if the value was sealed with another JWT_SECRET. */
export function unseal(sealed: string, purpose: string) {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = createDecipheriv(
    "aes-256-gcm",
    key(purpose),
    Buffer.from(iv, "base64url"),
  );
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    d.update(Buffer.from(data, "base64url")),
    d.final(),
  ]).toString("utf8");
}
