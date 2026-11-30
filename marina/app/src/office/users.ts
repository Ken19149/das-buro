// Admin: one customer's page — details, boats, bookings and history — and
// editing their contact details on their behalf.
import { HttpError, prisma } from "wasp/server";
import type {
  AdminSendLoginInvite,
  AdminUpdateUser,
  GetUserDetail,
} from "wasp/server/operations";
import * as z from "zod";
import { startMinutesFor } from "../booking/engine";
import { loadSettings } from "../booking/queue";
import { toDateKey, todayKey, type DateKey } from "../booking/time";
import { toMyBoat, type MyBoat } from "../onboarding/operations";
import { profileSchema } from "../onboarding/schemas";
import { audit } from "../server/audit";
import { requireAdmin } from "../server/auth";
import {
  createEmailLogin,
  ensureEmailFree,
  sendLoginInvite,
  sendLoginInviteSoon,
} from "../server/logins";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

export type UserBooking = {
  id: string;
  date: DateKey;
  period: "MORNING" | "AFTERNOON";
  status: "HELD" | "CONFIRMED" | "COMPLETED" | "NO_SHOW" | "CANCELLED";
  paymentStatus: string;
  priceOre: number;
  freeLift: boolean;
  noShowFeeOre: number | null;
  boatName: string;
  craneName: string;
  /** Exact time once fixed, otherwise the current queue estimate. */
  startMinutes: number | null;
  timeIsFinal: boolean;
  createdAt: Date;
  bookedByOffice: boolean;
  cancelledAt: Date | null;
  cancelledBy: string | null;
};

export type UserDetail = {
  id: string;
  customerNumber: number;
  email: string | null;
  /** Can log in on the website (false = phone customer made by the office). */
  hasLogin: boolean;
  /** Staff: logs in with an authenticator app. */
  totpEnabled: boolean;
  fullName: string | null;
  phone: string | null;
  preferredLanguage: "da" | "en";
  role: "CUSTOMER" | "OPERATOR" | "ADMIN";
  createdAt: Date;
  deletedAt: Date | null;
  membership: {
    memberNumber: string;
    status: "ACTIVE" | "INACTIVE";
    portFee: "FULL" | "HALF";
    paidYear: number | null;
  } | null;
  boats: MyBoat[];
  today: DateKey;
  bookings: UserBooking[];
};

export const getUserDetail: GetUserDetail<
  { userId: string },
  UserDetail
> = async (rawArgs, context) => {
  requireAdmin(context.user);
  const { userId } = ensureArgsSchemaOrThrowHttpError(
    z.object({ userId: z.string() }),
    rawArgs,
  );
  const [u, cranes, settings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      include: {
        auth: { select: { id: true } },
        twoFactor: { select: { enabledAt: true } },
        membership: {
          select: {
            memberNumber: true,
            status: true,
            portFee: true,
            paidYear: true,
          },
        },
        boats: {
          where: { archivedAt: null },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
        bookings: {
          // Unpaid holds that ran out were never real bookings.
          where: { status: { not: "EXPIRED" } },
          include: {
            block: { include: { crane: true } },
            boat: true,
            cancelledBy: { select: { fullName: true, email: true } },
          },
          orderBy: [
            { block: { date: "desc" } },
            { block: { startMinutes: "desc" } },
          ],
        },
      },
    }),
    prisma.crane.findMany(),
    loadSettings(prisma),
  ]);
  if (!u) throw new HttpError(404, "User not found");

  return {
    id: u.id,
    customerNumber: u.customerNumber,
    email: u.email,
    hasLogin: !!u.auth,
    totpEnabled: !!u.twoFactor?.enabledAt,
    fullName: u.fullName,
    phone: u.phone,
    preferredLanguage: u.preferredLanguage,
    role: u.role,
    createdAt: u.createdAt,
    deletedAt: u.deletedAt,
    membership: u.membership,
    boats: u.boats.map((b) => toMyBoat(b, cranes)),
    today: todayKey(new Date(), settings.timeZone),
    bookings: u.bookings.map((b) => ({
      id: b.id,
      date: toDateKey(b.block.date),
      period: b.block.period,
      status: b.status as UserBooking["status"],
      paymentStatus: b.paymentStatus,
      priceOre: b.priceOre,
      freeLift: b.freeLift,
      noShowFeeOre: b.noShowFeeOre,
      boatName: b.boat.name,
      craneName: b.block.crane.name,
      startMinutes:
        b.assignedStartMinutes ??
        (b.slotOffset !== null ? startMinutesFor(b.block, b.slotOffset) : null),
      timeIsFinal: b.assignedStartMinutes !== null,
      createdAt: b.createdAt,
      bookedByOffice: !!b.createdById && b.createdById !== b.customerId,
      cancelledAt: b.cancelledAt,
      cancelledBy:
        b.cancelledById === null
          ? null
          : b.cancelledById === b.customerId
            ? "CUSTOMER"
            : b.cancelledBy?.fullName ?? b.cancelledBy?.email ?? "—",
    })),
  };
};

const updateArgs = profileSchema.extend({
  userId: z.string(),
  // Empty = no email (phone customers without a login).
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.union([z.literal(""), z.email("validation.emailInvalid")])),
  preferredLanguage: z.enum(["da", "en"]),
});

/**
 * Admin edits a customer's name, phone, email and language (e.g. after a
 * phone call).
 * - Customer with a login: changing the email changes the login (same
 *   password). The email can't be removed.
 * - Customer without a login (booked by phone): adding an email creates a
 *   login and emails them a link to choose their password. Without this, the
 *   email would be taken and they could never sign up with it themselves.
 */
export const adminUpdateUser: AdminUpdateUser<
  z.infer<typeof updateArgs>,
  { invited: boolean }
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(updateArgs, rawArgs);
  const email = args.email || null;

  const invited = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: args.userId },
      include: { auth: { include: { identities: true } } },
    });
    if (!user || user.deletedAt) throw new HttpError(404, "User not found");
    if (user.auth && !email)
      throw new HttpError(400, "EMAIL_REQUIRED", { code: "EMAIL_REQUIRED" });

    const next = {
      fullName: args.fullName,
      phone: args.phone,
      email,
      preferredLanguage: args.preferredLanguage,
    };
    const changes: Record<string, { from: string | null; to: string | null }> =
      {};
    for (const key of Object.keys(next) as (keyof typeof next)[]) {
      if (user[key] !== next[key])
        changes[key] = { from: user[key], to: next[key] };
    }
    // An email without a login (e.g. added before logins were created here)
    // gets its login on the next save, even if nothing else changed.
    const needsLogin = !!email && !user.auth;
    if (Object.keys(changes).length === 0 && !needsLogin) return false;

    let createdLogin = false;
    if (email && (changes.email || needsLogin)) {
      await ensureEmailFree(tx, email, user.id);
      if (user.auth) {
        // The login identity is keyed by email: move it to the new address.
        await tx.authIdentity.updateMany({
          where: { authId: user.auth.id, providerName: "email" },
          data: { providerUserId: email },
        });
      } else {
        await createEmailLogin(tx, user.id, email);
        createdLogin = true;
      }
    }

    await tx.user.update({ where: { id: user.id }, data: next });
    await audit(tx, {
      actorId: admin.id,
      action: "user.update",
      entityType: "User",
      entityId: user.id,
      data: { ...changes, ...(createdLogin && { loginCreated: true }) },
    });
    return createdLogin;
  });
  if (invited) sendLoginInviteSoon(args.userId);
  return { invited };
};

/** Send (again) the "choose your password" email, e.g. after a phone call. */
export const adminSendLoginInvite: AdminSendLoginInvite<
  { userId: string },
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { userId } = ensureArgsSchemaOrThrowHttpError(
    z.object({ userId: z.string() }),
    rawArgs,
  );
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { auth: true },
  });
  if (!user || user.deletedAt || !user.email || !user.auth)
    throw new HttpError(400, "NO_LOGIN", { code: "NO_LOGIN" });
  await sendLoginInvite(userId);
  await audit(prisma, {
    actorId: admin.id,
    action: "user.invite",
    entityType: "User",
    entityId: userId,
  });
};
