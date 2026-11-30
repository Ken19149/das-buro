// Login security:
// - Staff (operators and admins) confirm every password login from their
//   email: two-step login, the second step being access to the mailbox.
// - Everyone else gets an email after each login, with a "this wasn't me" link
//   that logs the account out everywhere and leads to choosing a new password.
import { createHash, randomBytes } from "crypto";
import type { Request } from "express";
import type { LoginEvent, User } from "wasp/entities";
import { config, HttpError, prisma } from "wasp/server";
import {
  createPasswordResetLink,
  type OnAfterLoginHook,
  type OnBeforeLoginHook,
} from "wasp/server/auth";
import { invalidateAllSessionsForAuthId } from "wasp/server/auth/session";
import { emailSender } from "wasp/server/email";
import type {
  AnswerLoginCheck,
  CheckLoginApproval,
  GetLoginCheck,
} from "wasp/server/operations";
import { textToHtml } from "../server/logins";
import { checkLoginCode, usesApp } from "./twoFactor";

/** How long an approval link works. */
const APPROVAL_MINUTES = 15;
/** How long a "this wasn't me" link works. */
const NOT_ME_DAYS = 14;
/** Approval emails per staff account per APPROVAL_MINUTES (stops mail bombing). */
const MAX_PENDING = 5;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

function clientInfo(req: Request) {
  const header = (name: string) => {
    const v = req.headers[name];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const ip =
    header("cf-connecting-ip") ??
    header("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.ip;
  return {
    ip: ip?.slice(0, 64) ?? null,
    userAgent: header("user-agent")?.slice(0, 400) ?? null,
  };
}

/** "Chrome på Android" from a user agent: enough to recognise your device. */
export function describeDevice(ua: string | null, lang: "da" | "en") {
  const on = lang === "da" ? "på" : "on";
  if (!ua) return lang === "da" ? "Ukendt enhed" : "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : lang === "da"
                ? "En browser"
                : "A browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  return os ? `${browser} ${on} ${os}` : browser;
}

function formatWhen(d: Date, lang: "da" | "en") {
  return d.toLocaleString(lang === "da" ? "da-DK" : "en-GB", {
    timeZone: "Europe/Copenhagen",
    dateStyle: "full",
    timeStyle: "short",
  });
}

function detailLines(ev: LoginEvent, lang: "da" | "en") {
  const l = lang === "da";
  return [
    `${l ? "Tidspunkt" : "Time"}: ${formatWhen(ev.createdAt, lang)}`,
    `${l ? "Enhed" : "Device"}: ${describeDevice(ev.userAgent, lang)}`,
    ev.ip ? `${l ? "IP-adresse" : "IP address"}: ${ev.ip}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

const checkLink = (token: string) =>
  `${config.frontendUrl}/login-check?token=${token}`;

const texts = {
  da: {
    approvalSubject: "Godkend dit login hos Holbæk Marina",
    approval: (name: string, details: string, link: string) => [
      `Hej${name ? ` ${name}` : ""}`,
      "Nogen er ved at logge ind på din medarbejderkonto til kranbookingen:",
      details,
      `Er det dig? Åbn linket og tryk "Ja, det er mig". Linket virker i ${APPROVAL_MINUTES} minutter, og du kan åbne det på en anden enhed, fx din telefon:\n${link}`,
      `Er det ikke dig, så åbn linket og tryk "Det var ikke mig". Så kender en anden din adgangskode: du bliver logget ud alle steder og kan vælge en ny.`,
      "Venlig hilsen\nHolbæk Marina",
    ],
    noticeSubject: "Nyt login på din konto hos Holbæk Marina",
    notice: (name: string, details: string, link: string) => [
      `Hej${name ? ` ${name}` : ""}`,
      "Der er lige blevet logget ind på din konto til kranbooking:",
      details,
      "Var det dig, behøver du ikke gøre noget.",
      `Var det ikke dig, så åbn dette link. Så bliver du logget ud alle steder og kan vælge en ny adgangskode:\n${link}`,
      "Venlig hilsen\nHolbæk Marina",
    ],
  },
  en: {
    approvalSubject: "Approve your Holbæk Marina login",
    approval: (name: string, details: string, link: string) => [
      `Hi${name ? ` ${name}` : ""}`,
      "Someone is logging in to your staff account for crane booking:",
      details,
      `Is it you? Open the link and press "Yes, it's me". The link works for ${APPROVAL_MINUTES} minutes, and you can open it on another device, e.g. your phone:\n${link}`,
      `If it isn't you, open the link and press "It wasn't me". Then someone else knows your password: you will be logged out everywhere and can choose a new one.`,
      "Kind regards\nHolbæk Marina",
    ],
    noticeSubject: "New login to your Holbæk Marina account",
    notice: (name: string, details: string, link: string) => [
      `Hi${name ? ` ${name}` : ""}`,
      "Someone just logged in to your crane booking account:",
      details,
      "If it was you, you don't need to do anything.",
      `If it wasn't you, open this link. You will be logged out everywhere and can choose a new password:\n${link}`,
      "Kind regards\nHolbæk Marina",
    ],
  },
} as const;

async function sendLoginEmail(
  user: Pick<User, "email" | "fullName" | "preferredLanguage">,
  ev: LoginEvent,
  token: string,
  kind: "approval" | "notice",
) {
  if (!user.email) return;
  const lang = user.preferredLanguage;
  const t = texts[lang];
  const text = t[kind](
    user.fullName ?? "",
    detailLines(ev, lang),
    checkLink(token),
  ).join("\n\n");
  await emailSender.send({
    to: user.email,
    subject: kind === "approval" ? t.approvalSubject : t.noticeSubject,
    text,
    html: textToHtml(text),
  });
}

const fail = (status: number, code: string) =>
  new HttpError(status, code, { code });

// Set on the request when the login was approved by email, so the
// after-login hook doesn't send a second "new login" email.
const APPROVED = Symbol("loginApproved");

export const onBeforeLogin: OnBeforeLoginHook = async ({ user, req }) => {
  if (user.role === "CUSTOMER") return;
  // Authenticator app set up: its code replaces the approval email. The
  // "new login" email is still sent (onAfterLogin).
  if (await usesApp(user.id)) {
    await checkLoginCode(user.id, req.body?.totpCode);
    return;
  }
  // Dev seed accounts (admin@marina.test) can't receive email. Never in production.
  if (config.isDevelopment && user.email?.endsWith(".test")) return;

  const browserKey: unknown = req.body?.browserKey;
  if (
    typeof browserKey !== "string" ||
    browserKey.length < 32 ||
    browserKey.length > 200
  )
    throw fail(403, "LOGIN_APPROVAL_NEEDS_RELOAD");
  const keyHash = sha(browserKey);

  const existing = await prisma.loginEvent.findUnique({
    where: { browserKeyHash: keyHash },
  });
  if (existing) {
    const usable =
      existing.userId === user.id &&
      existing.approvedAt &&
      !existing.loggedInAt &&
      !existing.reportedAt &&
      existing.createdAt > minutesAgo(APPROVAL_MINUTES);
    if (usable) {
      // Claim it, so one approval gives exactly one session.
      const claimed = await prisma.loginEvent.updateMany({
        where: { id: existing.id, loggedInAt: null },
        data: { loggedInAt: new Date() },
      });
      if (claimed.count === 1) {
        (req as unknown as Record<symbol, boolean>)[APPROVED] = true;
        return;
      }
    }
    throw fail(403, "LOGIN_APPROVAL_INVALID");
  }

  const recent = await prisma.loginEvent.count({
    where: {
      userId: user.id,
      approvalTokenHash: { not: null },
      createdAt: { gt: minutesAgo(APPROVAL_MINUTES) },
    },
  });
  if (recent >= MAX_PENDING) throw fail(429, "LOGIN_APPROVAL_LIMIT");

  const token = newToken();
  const ev = await prisma.loginEvent.create({
    data: {
      userId: user.id,
      ...clientInfo(req),
      approvalTokenHash: sha(token),
      browserKeyHash: keyHash,
    },
  });
  try {
    await sendLoginEmail(user, ev, token, "approval");
  } catch (err) {
    console.error(`Login approval email failed for user ${user.id}:`, err);
    await prisma.loginEvent.delete({ where: { id: ev.id } });
    throw fail(503, "LOGIN_APPROVAL_EMAIL_FAILED");
  }
  throw fail(403, "LOGIN_APPROVAL_SENT");
};

export const onAfterLogin: OnAfterLoginHook = async ({ user, req }) => {
  if ((req as unknown as Record<symbol, boolean>)[APPROVED]) return;
  // Never fail a login over the notice: the session already exists.
  try {
    const token = newToken();
    const ev = await prisma.loginEvent.create({
      data: { userId: user.id, ...clientInfo(req), notMeTokenHash: sha(token) },
    });
    void sendLoginEmail(user, ev, token, "notice").catch((err) =>
      console.error(`Login notice email failed for user ${user.id}:`, err),
    );
  } catch (err) {
    console.error(`Login notice failed for user ${user.id}:`, err);
  }
};

// --- The page the email links to ------------------------------------------------

export type LoginCheckStatus =
  | "PENDING" // approval: waiting for an answer
  | "APPROVED"
  | "REPORTED" // "this wasn't me" was pressed
  | "EXPIRED";

export type LoginCheckInfo = {
  kind: "APPROVAL" | "NOTICE";
  status: LoginCheckStatus;
  createdAt: Date;
  device: string;
  ip: string | null;
};

async function findByToken(token: unknown) {
  if (typeof token !== "string" || token.length < 20 || token.length > 200)
    return null;
  const h = sha(token);
  return prisma.loginEvent.findFirst({
    where: { OR: [{ approvalTokenHash: h }, { notMeTokenHash: h }] },
    include: { user: true },
  });
}

function statusOf(ev: LoginEvent): LoginCheckStatus {
  if (ev.reportedAt) return "REPORTED";
  if (ev.approvalTokenHash) {
    if (ev.approvedAt) return "APPROVED";
    return ev.createdAt > minutesAgo(APPROVAL_MINUTES) ? "PENDING" : "EXPIRED";
  }
  return ev.createdAt > minutesAgo(NOT_ME_DAYS * 24 * 60)
    ? "PENDING"
    : "EXPIRED";
}

export const getLoginCheck: GetLoginCheck<
  { token: string; lang?: string },
  LoginCheckInfo
> = async ({ token, lang }) => {
  const ev = await findByToken(token);
  if (!ev || !ev.user.email) throw fail(404, "LOGIN_CHECK_NOT_FOUND");
  return {
    kind: ev.approvalTokenHash ? "APPROVAL" : "NOTICE",
    status: statusOf(ev),
    createdAt: ev.createdAt,
    device: describeDevice(ev.userAgent, lang === "en" ? "en" : "da"),
    ip: ev.ip,
  };
};

export const answerLoginCheck: AnswerLoginCheck<
  { token: string; answer: "APPROVE" | "NOT_ME" },
  { resetPath: string | null }
> = async ({ token, answer }) => {
  const ev = await findByToken(token);
  if (!ev || !ev.user.email || ev.user.deletedAt)
    throw fail(404, "LOGIN_CHECK_NOT_FOUND");
  const status = statusOf(ev);

  if (answer === "APPROVE") {
    if (!ev.approvalTokenHash || status !== "PENDING")
      throw fail(409, `LOGIN_CHECK_${status}`);
    await prisma.loginEvent.updateMany({
      where: { id: ev.id, approvedAt: null, reportedAt: null },
      data: { approvedAt: new Date() },
    });
    return { resetPath: null };
  }

  // "This wasn't me": works on a pending approval and on a recent notice.
  // An approval already used to log in can still be reported.
  if (status === "EXPIRED") throw fail(409, "LOGIN_CHECK_EXPIRED");
  const auth = await prisma.auth.findUnique({ where: { userId: ev.userId } });
  await prisma.$transaction([
    prisma.loginEvent.update({
      where: { id: ev.id },
      data: { reportedAt: ev.reportedAt ?? new Date() },
    }),
    prisma.auditLog.create({
      data: {
        actorId: ev.userId,
        action: "login.reportedNotMe",
        entityType: "User",
        entityId: ev.userId,
        data: { loginEventId: ev.id, ip: ev.ip, userAgent: ev.userAgent },
      },
    }),
  ]);
  if (auth) await invalidateAllSessionsForAuthId(auth.id);
  const link = await createPasswordResetLink(ev.user.email, "/password-reset");
  const url = new URL(link);
  return { resetPath: url.pathname + url.search };
};

/** Polled by the login page while a staff login waits for approval. */
export const checkLoginApproval: CheckLoginApproval<
  { browserKey: string },
  { status: LoginCheckStatus }
> = async ({ browserKey }) => {
  if (typeof browserKey !== "string" || browserKey.length < 32)
    return { status: "EXPIRED" };
  const ev = await prisma.loginEvent.findUnique({
    where: { browserKeyHash: sha(browserKey) },
  });
  if (!ev || ev.loggedInAt) return { status: "EXPIRED" };
  return { status: statusOf(ev) };
};
