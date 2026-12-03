// Logins the harbour office creates for customers (phone bookings), and the
// "choose your password" invitation that goes with them.
import { randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { config, HttpError, prisma } from "wasp/server";
import {
  createPasswordResetLink,
  createProviderId,
  sanitizeAndSerializeProviderData,
} from "wasp/server/auth";
import { emailSender } from "wasp/server/email";
import { loadSettings } from "../booking/queue";
import { langFor, mailText } from "./texts";

type Db = Prisma.TransactionClient | typeof prisma;

/** Throws EMAIL_TAKEN if another account (or login) already uses the email. */
export async function ensureEmailFree(
  db: Db,
  email: string,
  exceptUserId?: string,
) {
  const providerId = createProviderId("email", email);
  const [user, identity] = await Promise.all([
    db.user.findFirst({
      where: { email: providerId.providerUserId, id: { not: exceptUserId } },
    }),
    db.authIdentity.findFirst({
      where: {
        providerName: "email",
        providerUserId: providerId.providerUserId,
        auth: { userId: { not: exceptUserId } },
      },
    }),
  ]);
  if (user || identity)
    throw new HttpError(409, "EMAIL_TAKEN", { code: "EMAIL_TAKEN" });
}

/**
 * Give an existing user (made by the office) an email login. The password is
 * random and never shown to anyone: the customer chooses their own through
 * the invitation link or "Forgot your password?". The email counts as
 * verified, because the office got it from the customer.
 */
export async function createEmailLogin(db: Db, userId: string, email: string) {
  const providerId = createProviderId("email", email);
  const providerData = await sanitizeAndSerializeProviderData<"email">({
    hashedPassword: randomBytes(32).toString("hex"),
    isEmailVerified: true,
    emailVerificationSentAt: null,
    passwordResetSentAt: null,
  });
  await db.auth.create({
    data: {
      userId,
      identities: {
        create: {
          providerName: providerId.providerName,
          providerUserId: providerId.providerUserId,
          providerData,
        },
      },
    },
  });
}

/** Email the customer a link to choose their password. */
export async function sendLoginInvite(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.email || user.deletedAt) return;
  const settings = await loadSettings(prisma);
  const link = await createPasswordResetLink(user.email, "/password-reset");
  const lang = langFor(user.preferredLanguage);
  const m = (key: string, vars?: Record<string, string | number>) =>
    mailText(lang, key, vars);
  const phone = settings.contactPhone;
  const text = [
    m("common.greeting", { name: user.fullName ?? "" }).trim(),
    m("invite.intro", { email: user.email }),
    m("invite.link", { link }),
    m("invite.expired", { loginUrl: `${config.frontendUrl}/login` }),
    phone ? m("invite.callPhone", { phone }) : m("invite.call"),
    m("common.signature"),
  ].join("\n\n");
  await emailSender.send({
    to: user.email,
    subject: m("invite.subject"),
    text,
    html: textToHtml(text),
  });
}

/** Best effort after the account is saved: never fail the request over it. */
export function sendLoginInviteSoon(userId: string) {
  void sendLoginInvite(userId).catch((err) =>
    console.error(`Login invite failed for user ${userId}:`, err),
  );
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Plain text (paragraphs split by blank lines) → simple email HTML. */
export function textToHtml(text: string) {
  return text
    .split("\n\n")
    .map(
      (p) =>
        `<p>${escapeHtml(p)
          .replace(/\n/g, "<br>")
          .replace(/(https?:\/\/\S+)/g, (u) => `<a href="${u}">${u}</a>`)}</p>`,
    )
    .join("");
}

export type DeletedAccount = {
  email: string;
  name: string | null;
  language: "da" | "en";
  byCustomer: boolean;
};

/** Confirmation to the (old) email address after an account is deleted. */
export async function sendAccountDeleted(account: DeletedAccount) {
  const settings = await loadSettings(prisma);
  const lang = langFor(account.language);
  const m = (key: string, vars?: Record<string, string | number>) =>
    mailText(lang, key, vars);
  const phone = settings.contactPhone;
  const text = [
    m("common.greeting", { name: account.name ?? "" }).trim(),
    m(account.byCustomer ? "deleted.byCustomer" : "deleted.byOffice"),
    m("deleted.kept"),
    m("deleted.again"),
    phone ? m("deleted.notYouPhone", { phone }) : m("deleted.notYou"),
    m("common.signature"),
  ].join("\n\n");
  await emailSender.send({
    to: account.email,
    subject: m("deleted.subject"),
    text,
    html: textToHtml(text),
  });
}

/** Best effort after the deletion is saved: never fail the request over it. */
export function sendAccountDeletedSoon(account: DeletedAccount) {
  void sendAccountDeleted(account).catch((err) =>
    console.error("Account deleted email failed:", err),
  );
}
