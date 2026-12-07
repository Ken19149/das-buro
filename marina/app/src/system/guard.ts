// Extra protection for system changes (roles of staff, API keys, backups):
//
// 1. Only system administrators (OWNER) may make them (src/shared/roles.ts).
// 2. They must have the authenticator app and type a fresh code from it first;
//    the code unlocks system changes for UNLOCK_MINUTES. A stolen password or
//    mailbox is not enough.
// 3. Every system administrator gets an email about each change, so one person
//    can't quietly change things, and the change is in the activity log.
import { HttpError, prisma } from "wasp/server";
import type {
  ConfirmIdentity,
  GetIdentityStatus,
} from "wasp/server/operations";
import { emailSender } from "wasp/server/email";
import * as z from "zod";
import { checkLoginCode, usesApp } from "../auth/twoFactor";
import { requireStaff } from "../server/auth";
import { textToHtml } from "../server/logins";
import { langFor, mailText } from "../server/texts";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

const UNLOCK_MINUTES = 10;
const unlocked = new Map<string, number>(); // user id → until (ms)

const fail = (status: number, code: string) =>
  new HttpError(status, code, { code });

export type IdentityStatus = {
  appEnabled: boolean;
  unlockedUntil: number | null;
};

export const getIdentityStatus: GetIdentityStatus<
  void,
  IdentityStatus
> = async (_args, context) => {
  const user = requireStaff(context.user);
  const until = unlocked.get(user.id);
  return {
    appEnabled: await usesApp(user.id),
    unlockedUntil: until && until > Date.now() ? until : null,
  };
};

/** A code from the app unlocks system changes for a few minutes. */
export const confirmIdentity: ConfirmIdentity<
  { code: string },
  IdentityStatus
> = async (rawArgs, context) => {
  const user = requireStaff(context.user);
  const { code } = ensureArgsSchemaOrThrowHttpError(
    z.object({ code: z.string().trim().min(1).max(20) }),
    rawArgs,
  );
  if (!(await usesApp(user.id))) throw fail(403, "APP_REQUIRED");
  try {
    await checkLoginCode(user.id, code);
  } catch (e) {
    const c = (e as HttpError).data as { code?: string } | undefined;
    throw fail(
      400,
      c?.code === "LOGIN_TOTP_LIMIT" ? "TOTP_LIMIT" : "TOTP_WRONG_CODE",
    );
  }
  const until = Date.now() + UNLOCK_MINUTES * 60_000;
  unlocked.set(user.id, until);
  return { appEnabled: true, unlockedUntil: until };
};

/** Throws IDENTITY_REQUIRED (or APP_REQUIRED) unless a code was typed recently. */
export async function requireConfirmed(userId: string) {
  const until = unlocked.get(userId);
  if (until && until > Date.now()) return;
  if (!(await usesApp(userId))) throw fail(403, "APP_REQUIRED");
  throw fail(403, "IDENTITY_REQUIRED");
}

/** Forget unlocks, e.g. after a restore replaced every account. */
export const forgetUnlocks = () => unlocked.clear();

/** Email every system administrator about a system change. Never throws. */
export async function notifyOwners(
  actor: { fullName: string | null; email: string | null },
  whatKey: string,
  vars: Record<string, string> = {},
) {
  try {
    const owners = await prisma.user.findMany({
      where: { role: "OWNER", deletedAt: null, email: { not: null } },
      select: { email: true, preferredLanguage: true },
    });
    const who = actor.fullName || actor.email || "?";
    await Promise.all(
      owners.map((o) => {
        const lang = langFor(o.preferredLanguage);
        const m = (k: string, v?: Record<string, string>) =>
          mailText(lang, k, v);
        const what = m(`system.${whatKey}`, vars);
        const time = new Date().toLocaleString(
          lang === "da" ? "da-DK" : "en-GB",
          {
            timeZone: "Europe/Copenhagen",
            dateStyle: "short",
            timeStyle: "short",
          },
        );
        const text = [
          m("system.notice", { who }),
          m("system.noticeWhat", { what, time }),
          m("system.noticeCheck", { who }),
          m("common.signature"),
        ].join("\n\n");
        return emailSender.send({
          to: o.email!,
          subject: m("system.noticeSubject", { what }),
          text,
          html: textToHtml(text),
        });
      }),
    );
  } catch (err) {
    console.error("Could not email the system administrators:", err);
  }
}

/** A role's name in the recipient's language, for notices. */
export const roleName = (role: string) => mailText("da", `system.role${role}`);
