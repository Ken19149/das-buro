// Login security:
// - Staff (operators and admins) confirm every password login from their
//   email: two-step login, the second step being access to the mailbox.
// - Everyone else gets an email after each login, with a "this wasn't me" link
//   that logs the account out everywhere and leads to choosing a new password.
import { createHash, randomBytes } from "crypto";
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
import { langFor, mailText, type Lang } from "../server/texts";
import { describeDevice } from "../shared/device";
import { clientInfo, logLogin } from "./loginLog";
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

function formatWhen(d: Date, lang: Lang) {
  return d.toLocaleString(lang === "da" ? "da-DK" : "en-GB", {
    timeZone: "Europe/Copenhagen",
    dateStyle: "full",
    timeStyle: "short",
  });
}

function detailLines(ev: LoginEvent, lang: Lang) {
  return [
    mailText(lang, "login.time", { time: formatWhen(ev.createdAt, lang) }),
    mailText(lang, "login.device", {
      device: describeDevice(ev.userAgent, lang),
    }),
    ev.ip ? mailText(lang, "login.ip", { ip: ev.ip }) : null,
    ev.place ? mailText(lang, "login.place", { place: ev.place }) : null,
  ]
    .filter(Boolean)
    .join("\n");
}

const checkLink = (token: string) =>
  `${config.frontendUrl}/login-check?token=${token}`;

async function sendLoginEmail(
  user: Pick<User, "email" | "fullName" | "preferredLanguage">,
  ev: LoginEvent,
  token: string,
  kind: "approval" | "notice",
) {
  if (!user.email) return;
  const lang = langFor(user.preferredLanguage);
  const m = (key: string, vars?: Record<string, string | number>) =>
    mailText(lang, key, vars);
  const link = checkLink(token);
  const text = [
    m("common.greeting", { name: user.fullName ?? "" }).trim(),
    m(`login.${kind}Intro`),
    detailLines(ev, lang),
    m(`login.${kind}Yes`, { minutes: APPROVAL_MINUTES, link }),
    m(`login.${kind}No`, { link }),
    m("common.signature"),
  ].join("\n\n");
  await emailSender.send({
    to: user.email,
    subject: m(`login.${kind}Subject`),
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
  // Never fail a login over the log: the session already exists.
  await logLogin(user.id, "login.in", req).catch((err) =>
    console.error(`Login log failed for user ${user.id}:`, err),
  );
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
        data: { ip: ev.ip, userAgent: ev.userAgent, place: ev.place },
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
