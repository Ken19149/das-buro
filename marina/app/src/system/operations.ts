// System → Forbindelser: Stripe, Resend and the email sender, set by a system
// administrator who has confirmed with the authenticator app.
import { config, HttpError } from "wasp/server";
import type {
  GetConnections,
  GetStaffList,
  SaveResendKey,
  SaveSender,
  SaveStripeKey,
  SaveStripeWebhookSecret,
  SendTestEmail,
} from "wasp/server/operations";
import { emailSender } from "wasp/server/email";
import Stripe from "stripe";
import type { AuthUser } from "wasp/auth";
import * as z from "zod";
import { audit } from "../server/audit";
import { requirePermission } from "../server/auth";
import { prisma } from "wasp/server";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import {
  connection,
  saveConnection,
  senderField,
  unreadableKeys,
} from "./connections";
import { notifyOwners, requireConfirmed } from "./guard";

const fail = (status: number, code: string, extra?: object) =>
  new HttpError(status, code, { code, ...extra });

export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
] as const;

const webhookUrl = () => `${config.serverUrl}/payments/stripe-webhook`;
const last4 = (v?: string) => (v ? v.slice(-4) : null);

export type Connections = {
  stripe: {
    source: "website" | "server" | null;
    live: boolean;
    last4: string | null;
    webhookSet: boolean;
    webhookUrl: string;
  };
  resend: { source: "website" | "server" | null; last4: string | null };
  sender: { address: string; name: string };
  unreadable: string[];
};

export const getConnections: GetConnections<void, Connections> = async (
  _args,
  context,
) => {
  requirePermission(context.user, "system.keys");
  const sk = connection("stripe.secretKey");
  const rk = connection("resend.apiKey");
  return {
    stripe: {
      source: sk.source,
      live: !!sk.value?.match(/^(sk|rk)_live_/),
      last4: last4(sk.value),
      webhookSet: !!connection("stripe.webhookSecret").value,
      webhookUrl: webhookUrl(),
    },
    resend: { source: rk.source, last4: last4(rk.value) },
    sender: {
      address: connection("mail.fromAddress").value ?? "",
      name: connection("mail.fromName").value ?? "",
    },
    unreadable: unreadableKeys(),
  };
};

async function guard(context: { user?: AuthUser }) {
  const user = requirePermission(context.user, "system.keys");
  await requireConfirmed(user.id);
  return user;
}

const log = (actorId: string, action: string, data?: object) =>
  audit(prisma, {
    actorId,
    action,
    entityType: "System",
    entityId: "connections",
    data: data as never,
  });

export type StripeResult = {
  webhook: "created" | "failed";
  webhookError?: string;
  mobilePay: boolean | null;
  live: boolean;
};

/**
 * Checks the key, makes the webhook (so Stripe tells the system about
 * payments) and checks that MobilePay is on. Old webhooks to the same address
 * are removed: their secret is unknown and they would only fail.
 */
export const saveStripeKey: SaveStripeKey<
  { key: string },
  StripeResult
> = async (rawArgs, context) => {
  const user = await guard(context);
  const { key } = ensureArgsSchemaOrThrowHttpError(
    z.object({
      key: z
        .string()
        .trim()
        .regex(/^(sk|rk)_(live|test)_\w+$/),
    }),
    rawArgs,
  );
  const client = new Stripe(key);
  let existing: Stripe.WebhookEndpoint[];
  try {
    existing = (await client.webhookEndpoints.list({ limit: 100 })).data;
  } catch (e) {
    throw fail(400, "STRIPE_KEY_INVALID", {
      detail: (e as Error).message,
    });
  }

  let webhook: StripeResult["webhook"] = "created";
  let webhookError: string | undefined;
  try {
    const created = await client.webhookEndpoints.create({
      url: webhookUrl(),
      enabled_events: [...WEBHOOK_EVENTS],
      description: "Kranbooking (oprettet af systemet)",
      metadata: { marina: "1" },
    });
    for (const old of existing.filter((w) => w.url === webhookUrl()))
      await client.webhookEndpoints.del(old.id).catch(() => undefined);
    await saveConnection("stripe.webhookSecret", created.secret!, user.id);
    await saveConnection("stripe.webhookId", created.id, user.id);
  } catch (e) {
    webhook = "failed";
    webhookError = (e as Error).message;
  }
  await saveConnection("stripe.secretKey", key, user.id);

  let mobilePay: boolean | null = null;
  try {
    const configs = await client.paymentMethodConfigurations.list({
      limit: 10,
    });
    mobilePay = configs.data.some(
      (c) =>
        (c as unknown as { mobilepay?: { available?: boolean } }).mobilepay
          ?.available,
    );
  } catch {
    mobilePay = null;
  }
  const live = /^(sk|rk)_live_/.test(key);
  await log(user.id, "system.stripe", { live, last4: last4(key), webhook });
  await notifyOwners(user, "whatStripe");
  return { webhook, webhookError, mobilePay, live };
};

/** When the webhook can't be made automatically (e.g. on a test machine). */
export const saveStripeWebhookSecret: SaveStripeWebhookSecret<
  { secret: string },
  void
> = async (rawArgs, context) => {
  const user = await guard(context);
  const { secret } = ensureArgsSchemaOrThrowHttpError(
    z.object({
      secret: z
        .string()
        .trim()
        .regex(/^whsec_\w+$/),
    }),
    rawArgs,
  );
  await saveConnection("stripe.webhookSecret", secret, user.id);
  await log(user.id, "system.stripeWebhook");
  await notifyOwners(user, "whatStripe");
};

export type ResendResult = {
  fullAccess: boolean;
  domains: { name: string; verified: boolean }[];
};

async function checkResendKey(key: string): Promise<ResendResult> {
  const res = await fetch("https://api.resend.com/domains", {
    headers: { Authorization: `Bearer ${key}` },
  });
  const body = (await res.json().catch(() => ({}))) as {
    name?: string;
    data?: { name: string; status: string }[];
  };
  if (res.ok)
    return {
      fullAccess: true,
      domains: (body.data ?? []).map((d) => ({
        name: d.name,
        verified: d.status === "verified",
      })),
    };
  // A "sending access" key works but may not list domains.
  if (body.name === "restricted_api_key")
    return { fullAccess: false, domains: [] };
  throw fail(400, "RESEND_KEY_INVALID");
}

export const saveResendKey: SaveResendKey<
  { key: string },
  ResendResult
> = async (rawArgs, context) => {
  const user = await guard(context);
  const { key } = ensureArgsSchemaOrThrowHttpError(
    z.object({
      key: z
        .string()
        .trim()
        .regex(/^re_\w+$/),
    }),
    rawArgs,
  );
  const result = await checkResendKey(key);
  await saveConnection("resend.apiKey", key, user.id);
  await log(user.id, "system.resend", { last4: last4(key) });
  await notifyOwners(user, "whatResend");
  return result;
};

export const saveSender: SaveSender<
  { address: string; name: string },
  { domainVerified: boolean | null }
> = async (rawArgs, context) => {
  const user = await guard(context);
  const { address, name } = ensureArgsSchemaOrThrowHttpError(
    z.object({
      address: z.string().trim().toLowerCase().email().max(200),
      name: z.string().trim().min(1).max(80),
    }),
    rawArgs,
  );
  await saveConnection("mail.fromAddress", address, user.id);
  await saveConnection("mail.fromName", name, user.id);
  await log(user.id, "system.sender", { address, name });
  await notifyOwners(user, "whatSender", { sender: senderField() });

  const key = connection("resend.apiKey").value;
  let domainVerified: boolean | null = null;
  if (key) {
    const r = await checkResendKey(key).catch(() => null);
    const domain = address.split("@")[1];
    if (r?.fullAccess)
      domainVerified = r.domains.some((d) => d.name === domain && d.verified);
  }
  return { domainVerified };
};

/** To the administrator's own address: proves key, sender and domain work. */
export const sendTestEmail: SendTestEmail<void, { to: string }> = async (
  _args,
  context,
) => {
  const user = requirePermission(context.user, "system.keys");
  if (!user.email) throw fail(400, "NO_EMAIL");
  try {
    await emailSender.send({
      to: user.email,
      subject: "Test fra bookingsystemet",
      text: `Det virker. E-mails bliver sendt fra ${senderField()}.`,
      html: `<p>Det virker. E-mails bliver sendt fra ${senderField().replace(
        /</g,
        "&lt;",
      )}.</p>`,
    });
  } catch (e) {
    throw fail(502, "EMAIL_FAILED", { detail: (e as Error).message });
  }
  return { to: user.email };
};

export type StaffRow = {
  id: string;
  name: string;
  email: string | null;
  role: "OPERATOR" | "ADMIN" | "OWNER";
  appEnabled: boolean;
};

/** Everyone with a staff role, for the roles page. */
export const getStaffList: GetStaffList<void, StaffRow[]> = async (
  _args,
  context,
) => {
  requirePermission(context.user, "office.customers");
  const users = await prisma.user.findMany({
    where: { role: { not: "CUSTOMER" }, deletedAt: null },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      twoFactor: { select: { enabledAt: true } },
    },
    orderBy: [{ role: "desc" }, { fullName: "asc" }],
  });
  return users.map((u) => ({
    id: u.id,
    name: u.fullName || u.email || "—",
    email: u.email,
    role: u.role as StaffRow["role"],
    appEnabled: !!u.twoFactor?.enabledAt,
  }));
};
