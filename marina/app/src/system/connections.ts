// The outside services the system uses, set by a system administrator in the
// website (System → Forbindelser) and stored encrypted in SystemSetting. The
// server's environment (.env) is only a fallback, so a new installation needs
// nothing but the address and the Cloudflare tunnel to start.
import Stripe from "stripe";
import { config, prisma } from "wasp/server";
import { emailSender } from "wasp/server/email";
import { seal, unseal } from "../server/secrets";

const PURPOSE = "marina-connection";
const SECRET_KEYS = new Set([
  "stripe.secretKey",
  "stripe.webhookSecret",
  "resend.apiKey",
]);
export type ConnectionKey =
  | "stripe.secretKey"
  | "stripe.webhookSecret"
  | "stripe.webhookId"
  | "resend.apiKey"
  | "mail.fromAddress"
  | "mail.fromName";

/** Values from the database (decrypted). Missing = not set in the website. */
let values: Partial<Record<ConnectionKey, string>> = {};
/** Keys that are stored but can't be decrypted (another JWT_SECRET). */
let unreadable: ConnectionKey[] = [];

export async function loadConnections() {
  const rows = await prisma.systemSetting.findMany();
  const next: typeof values = {};
  const bad: ConnectionKey[] = [];
  for (const r of rows) {
    const k = r.key as ConnectionKey;
    try {
      next[k] = SECRET_KEYS.has(k) ? unseal(r.value, PURPOSE) : r.value;
    } catch {
      bad.push(k);
    }
  }
  values = next;
  unreadable = bad;
  if (bad.length)
    console.error(
      `Stored keys can't be read (JWT_SECRET changed?): ${bad.join(
        ", ",
      )}. Enter them again under System.`,
    );
}

export const unreadableKeys = () => unreadable;

export async function saveConnection(
  key: ConnectionKey,
  value: string | null,
  userId: string,
) {
  if (value === null) {
    await prisma.systemSetting.deleteMany({ where: { key } });
  } else {
    const stored = SECRET_KEYS.has(key) ? seal(value, PURPOSE) : value;
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: stored, updatedById: userId },
      update: { value: stored, updatedById: userId },
    });
  }
  await loadConnections();
}

const env = (name: string) => {
  const v = process.env[name]?.trim();
  return v && !v.startsWith("ikke_sat") ? v : undefined;
};

/** The value and where it came from. */
export function connection(key: ConnectionKey): {
  value: string | undefined;
  source: "website" | "server" | null;
} {
  if (values[key]) return { value: values[key], source: "website" };
  const fallback = {
    "stripe.secretKey": env("STRIPE_API_KEY"),
    "stripe.webhookSecret": env("STRIPE_WEBHOOK_SECRET"),
    "stripe.webhookId": undefined,
    "resend.apiKey": env("RESEND_API_KEY"),
    // The development sender as in src/server/emailSender.wasp.ts.
    "mail.fromAddress":
      env("MAIL_FROM_ADDRESS") ??
      (config.isDevelopment ? "noreply@beready.agency" : undefined),
    "mail.fromName": env("MAIL_FROM_NAME") ?? "Holbæk Marina",
  }[key];
  return { value: fallback, source: fallback ? "server" : null };
}

// --- Stripe --------------------------------------------------------------------

let stripeClient: { key: string; client: Stripe } | null = null;

export function currentStripe(): Stripe {
  const key = connection("stripe.secretKey").value;
  if (!key) throw new Error("Stripe is not connected (System → Forbindelser)");
  if (stripeClient?.key !== key)
    stripeClient = { key, client: new Stripe(key) };
  return stripeClient.client;
}

export function webhookSecret(): string {
  const s = connection("stripe.webhookSecret").value;
  if (!s) throw new Error("No Stripe webhook secret (System → Forbindelser)");
  return s;
}

// --- Email -----------------------------------------------------------------------

let resendClient: {
  key: string;
  send: (b: object) => Promise<unknown>;
} | null = null;

async function resendSend(key: string, body: object) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok)
    throw new Error(`Resend ${res.status}: ${String(data.message ?? "")}`);
  return data;
}

export function senderField() {
  const name = connection("mail.fromName").value ?? "";
  const address = connection("mail.fromAddress").value ?? "";
  return name ? `${name.replace(/[<>"]/g, "")} <${address}>` : address;
}

/**
 * Every email — ours and Wasp's own (verify email, new password) — goes
 * through emailSender.send. Replacing it here makes them use the key and
 * sender from the website, read at the moment of sending.
 */
export function useWebsiteEmailSettings() {
  emailSender.send = async (email) => {
    const key = connection("resend.apiKey").value;
    if (!key || !connection("mail.fromAddress").value) {
      // A new installation: the first system administrator must confirm their
      // email before they can enter the key. Whoever runs the server can
      // read the email here (./marina.sh log server).
      console.warn(
        `EMAIL NOT SENT (email is not set up under System yet)\nTo: ${email.to}\nSubject: ${email.subject}\n${email.text}`,
      );
      return undefined as never;
    }
    if (resendClient?.key !== key)
      resendClient = { key, send: (b) => resendSend(key, b) };
    return (await resendClient.send({
      from: senderField(),
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    })) as never;
  };
}
