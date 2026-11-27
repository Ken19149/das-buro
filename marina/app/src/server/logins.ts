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

const inviteTexts = {
  da: {
    subject: "Din konto til kranbooking hos Holbæk Marina",
    lines: (a: InviteArgs) => [
      `Hej ${a.name}`,
      `Havnekontoret har oprettet en konto til dig, så du kan se og booke krantider på nettet. Du logger ind med denne e-mail: ${a.email}`,
      `Vælg din adgangskode her (linket virker i 30 minutter):\n${a.link}`,
      `Er linket udløbet, så gå til ${a.loginUrl}, tryk "Glemt din adgangskode?" og skriv din e-mail. Så får du et nyt link.`,
      `Du kan også bare ringe til havnekontoret, når du vil booke${
        a.phone ? `: ${a.phone}` : "."
      }`,
      `Venlig hilsen\nHolbæk Marina`,
    ],
  },
  en: {
    subject: "Your crane booking account at Holbæk Marina",
    lines: (a: InviteArgs) => [
      `Hi ${a.name}`,
      `The harbour office has created an account for you, so you can see and book crane times online. You log in with this email: ${a.email}`,
      `Choose your password here (the link works for 30 minutes):\n${a.link}`,
      `If the link has expired, go to ${a.loginUrl}, press "Forgot your password?" and enter your email. You will get a new link.`,
      `You can also just call the harbour office when you want to book${
        a.phone ? `: ${a.phone}` : "."
      }`,
      `Kind regards\nHolbæk Marina`,
    ],
  },
} as const;

type InviteArgs = {
  name: string;
  email: string;
  link: string;
  loginUrl: string;
  phone: string | null;
};

/** Email the customer a link to choose their password. */
export async function sendLoginInvite(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.email || user.deletedAt) return;
  const settings = await loadSettings(prisma);
  const link = await createPasswordResetLink(user.email, "/password-reset");
  const t = inviteTexts[user.preferredLanguage];
  const text = t
    .lines({
      name: user.fullName ?? "",
      email: user.email,
      link,
      loginUrl: `${config.frontendUrl}/login`,
      phone: settings.contactPhone,
    })
    .join("\n\n");
  await emailSender.send({
    to: user.email,
    subject: t.subject,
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

/** Plain text (paragraphs split by blank lines) → simple email HTML. */
export function textToHtml(text: string) {
  return text
    .split("\n\n")
    .map(
      (p) =>
        `<p>${p
          .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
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

const deletedTexts = {
  da: {
    subject: "Din konto hos Holbæk Marina er slettet",
    lines: (a: DeletedAccount, phone: string | null) => [
      `Hej${a.name ? ` ${a.name}` : ""}`,
      a.byCustomer
        ? "Du har slettet din konto til kranbooking hos Holbæk Marina."
        : "Havnekontoret har slettet din konto til kranbooking hos Holbæk Marina.",
      "Dit login og din e-mail er fjernet, så du kan ikke længere logge ind. Bookinger, du har haft, gemmes i havnens regnskab.",
      "Vil du booke igen senere, kan du oprette en ny konto med samme e-mail.",
      `Var det ikke dig, så kontakt havnekontoret${
        phone ? ` på ${phone}` : ""
      }.`,
      "Venlig hilsen\nHolbæk Marina",
    ],
  },
  en: {
    subject: "Your Holbæk Marina account has been deleted",
    lines: (a: DeletedAccount, phone: string | null) => [
      `Hi${a.name ? ` ${a.name}` : ""}`,
      a.byCustomer
        ? "You have deleted your crane booking account at Holbæk Marina."
        : "The harbour office has deleted your crane booking account at Holbæk Marina.",
      "Your login and email have been removed, so you can no longer log in. Bookings you have had are kept for the harbour's records.",
      "If you want to book again later, you can create a new account with the same email.",
      `If this wasn't you, please contact the harbour office${
        phone ? ` on ${phone}` : ""
      }.`,
      "Kind regards\nHolbæk Marina",
    ],
  },
} as const;

/** Confirmation to the (old) email address after an account is deleted. */
export async function sendAccountDeleted(account: DeletedAccount) {
  const settings = await loadSettings(prisma);
  const t = deletedTexts[account.language];
  const text = t.lines(account, settings.contactPhone).join("\n\n");
  await emailSender.send({
    to: account.email,
    subject: t.subject,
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
