// Authenticator app (TOTP) for staff: setup from the account page, the code
// step at login (see loginSecurity.onBeforeLogin), recovery codes, and an
// admin reset for a lost phone.
import { createHash, randomInt } from "crypto";
import QRCode from "qrcode";
import { HttpError, prisma } from "wasp/server";
import { seal as sealWith, unseal as unsealWith } from "../server/secrets";
import type {
  ConfirmTwoFactorSetup,
  DisableTwoFactor,
  GetTwoFactorStatus,
  ResetTwoFactor,
  StartTwoFactorSetup,
} from "wasp/server/operations";
import * as z from "zod";
import { emailSender } from "wasp/server/email";
import { requireAdmin, requireStaff } from "../server/auth";
import { textToHtml } from "../server/logins";
import { langFor, mailText } from "../server/texts";
import { canResetApp, isAdmin } from "../shared/roles";
import { notifyOwners, requireConfirmed } from "../system/guard";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { newTotpSecret, otpauthUri, verifyTotp } from "./totp";

const ISSUER = "Holbæk Marina";
const RECOVERY_CODES = 8;
const fail = (status: number, code: string) =>
  new HttpError(status, code, { code });

// Secrets at rest: see src/server/secrets.ts.
const seal = (plain: string) => sealWith(plain, "marina-totp");
const unseal = (sealed: string) => unsealWith(sealed, "marina-totp");

// --- Recovery codes: "k7m2-p9xq", stored as hashes -------------------------------

const CODE_CHARS = "23456789abcdefghjkmnpqrstuvwxyz"; // no 0/o, 1/l/i
const normalise = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, "");
const hashCode = (c: string) =>
  createHash("sha256")
    .update(`marina-recovery:${normalise(c)}`)
    .digest("hex");

function newRecoveryCodes() {
  return Array.from({ length: RECOVERY_CODES }, () => {
    const s = Array.from(
      { length: 8 },
      () => CODE_CHARS[randomInt(CODE_CHARS.length)],
    ).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

// --- Login step ------------------------------------------------------------------

// Wrong codes per user, to stop guessing (6 digits = 1 in a million per try).
const failures = new Map<string, { count: number; since: number }>();
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;

/**
 * Check the code typed at login: a 6-digit app code or a recovery code (used
 * up). Throws LOGIN_TOTP_REQUIRED / _INVALID / _LIMIT.
 */
export async function checkLoginCode(userId: string, code: unknown) {
  if (typeof code !== "string" || !code.trim())
    throw fail(403, "LOGIN_TOTP_REQUIRED");

  const f = failures.get(userId);
  if (f && Date.now() - f.since > FAILURE_WINDOW_MS) failures.delete(userId);
  if ((failures.get(userId)?.count ?? 0) >= MAX_FAILURES)
    throw fail(429, "LOGIN_TOTP_LIMIT");

  const tf = await prisma.twoFactor.findUnique({ where: { userId } });
  const step = tf?.secret
    ? verifyTotp(unseal(tf.secret), code, new Date(), tf.lastStep)
    : null;
  if (tf && step !== null) {
    // Only if no one else used this step in the meantime.
    const ok = await prisma.twoFactor.updateMany({
      where: { userId, OR: [{ lastStep: null }, { lastStep: { lt: step } }] },
      data: { lastStep: step },
    });
    if (ok.count === 1) {
      failures.delete(userId);
      return;
    }
  } else if (tf && normalise(code).length === 8) {
    const h = hashCode(code);
    if (tf.recoveryCodes.includes(h)) {
      await prisma.$transaction([
        prisma.twoFactor.update({
          where: { userId },
          data: { recoveryCodes: tf.recoveryCodes.filter((c) => c !== h) },
        }),
        prisma.auditLog.create({
          data: {
            actorId: userId,
            action: "auth.totp.recoveryCodeUsed",
            entityType: "User",
            entityId: userId,
            data: { left: tf.recoveryCodes.length - 1 },
          },
        }),
      ]);
      failures.delete(userId);
      return;
    }
  }

  const now = failures.get(userId) ?? { count: 0, since: Date.now() };
  failures.set(userId, { ...now, count: now.count + 1 });
  throw fail(403, "LOGIN_TOTP_INVALID");
}

/** Whether the staff member logs in with an app code. */
export async function usesApp(userId: string) {
  const tf = await prisma.twoFactor.findUnique({ where: { userId } });
  return !!tf?.enabledAt;
}

// --- Account page operations ---------------------------------------------------

export type TwoFactorStatus = {
  enabled: boolean;
  enabledAt: Date | null;
  recoveryCodesLeft: number;
};

export const getTwoFactorStatus: GetTwoFactorStatus<
  void,
  TwoFactorStatus
> = async (_args, context) => {
  const user = requireStaff(context.user);
  const tf = await prisma.twoFactor.findUnique({ where: { userId: user.id } });
  return {
    enabled: !!tf?.enabledAt,
    enabledAt: tf?.enabledAt ?? null,
    recoveryCodesLeft: tf?.enabledAt ? tf.recoveryCodes.length : 0,
  };
};

/** Step 1: a new secret, shown as a QR code (and as text to type in). */
export const startTwoFactorSetup: StartTwoFactorSetup<
  void,
  { secret: string; qrSvg: string }
> = async (_args, context) => {
  const user = requireStaff(context.user);
  if (await usesApp(user.id)) throw fail(409, "TOTP_ALREADY_ENABLED");
  const secret = newTotpSecret();
  await prisma.twoFactor.upsert({
    where: { userId: user.id },
    create: { userId: user.id, pendingSecret: seal(secret) },
    update: { pendingSecret: seal(secret) },
  });
  const uri = otpauthUri(
    secret,
    user.email ?? `kunde ${user.customerNumber}`,
    ISSUER,
  );
  const qrSvg = await QRCode.toString(uri, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
  });
  return { secret: secret.match(/.{1,4}/g)!.join(" "), qrSvg };
};

const codeArgs = z.object({ code: z.string().trim().min(1).max(20) });

/** Step 2: the first code from the app proves it's set up. */
export const confirmTwoFactorSetup: ConfirmTwoFactorSetup<
  z.infer<typeof codeArgs>,
  { recoveryCodes: string[] }
> = async (rawArgs, context) => {
  const user = requireStaff(context.user);
  const { code } = ensureArgsSchemaOrThrowHttpError(codeArgs, rawArgs);
  const tf = await prisma.twoFactor.findUnique({ where: { userId: user.id } });
  if (!tf?.pendingSecret || tf.enabledAt) throw fail(409, "TOTP_NO_SETUP");
  const step = verifyTotp(unseal(tf.pendingSecret), code);
  if (step === null) throw fail(400, "TOTP_WRONG_CODE");

  const recoveryCodes = newRecoveryCodes();
  await prisma.$transaction([
    prisma.twoFactor.update({
      where: { userId: user.id },
      data: {
        secret: tf.pendingSecret,
        pendingSecret: null,
        enabledAt: new Date(),
        lastStep: step,
        recoveryCodes: recoveryCodes.map(hashCode),
      },
    }),
    prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "auth.totp.enable",
        entityType: "User",
        entityId: user.id,
      },
    }),
  ]);
  return { recoveryCodes };
};

/** Turn the app off again (back to email approval). Needs a current code. */
export const disableTwoFactor: DisableTwoFactor<
  z.infer<typeof codeArgs>,
  void
> = async (rawArgs, context) => {
  const user = requireStaff(context.user);
  const { code } = ensureArgsSchemaOrThrowHttpError(codeArgs, rawArgs);
  if (!(await usesApp(user.id))) return;
  try {
    await checkLoginCode(user.id, code);
  } catch {
    throw fail(400, "TOTP_WRONG_CODE");
  }
  await clearTwoFactor(user.id, user.id, "auth.totp.disable");
};

async function clearTwoFactor(userId: string, actorId: string, action: string) {
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId } }),
    prisma.auditLog.create({
      data: { actorId, action, entityType: "User", entityId: userId },
    }),
  ]);
}

/**
 * Lost phone and recovery codes: an admin turns the app off for someone else
 * (crane operators: office staff; office staff and system administrators: a
 * system administrator who confirms with their own app). The person falls back
 * to email approval, can set the app up again, and is told by email.
 */
export const resetTwoFactor: ResetTwoFactor<{ userId: string }, void> = async (
  rawArgs,
  context,
) => {
  const admin = requireAdmin(context.user);
  const { userId } = ensureArgsSchemaOrThrowHttpError(
    z.object({ userId: z.string() }),
    rawArgs,
  );
  if (userId === admin.id) throw fail(400, "TOTP_RESET_SELF");
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target || target.deletedAt) throw new HttpError(404, "User not found");
  if (!canResetApp(admin, target)) throw fail(403, "NOT_ALLOWED");
  const staff = isAdmin(target);
  if (staff) await requireConfirmed(admin.id);
  await clearTwoFactor(userId, admin.id, "auth.totp.reset");

  const by = admin.fullName || admin.email || "";
  if (target.email) {
    const lang = langFor(target.preferredLanguage);
    const m = (k: string, v?: Record<string, string>) => mailText(lang, k, v);
    const text = [
      m("common.greeting", { name: target.fullName ?? "" }).trim(),
      m("system.appReset", { by }),
      m("common.signature"),
    ].join("\n\n");
    await emailSender
      .send({
        to: target.email,
        subject: m("system.appResetSubject"),
        text,
        html: textToHtml(text),
      })
      .catch((err) => console.error("App reset email failed:", err));
  }
  if (staff)
    await notifyOwners(admin, "whatAppReset", {
      user: target.fullName || target.email || "",
    });
};
