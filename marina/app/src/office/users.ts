// Admin: one customer's page — details, boats, bookings and history — and
// editing their contact details on their behalf.
import { HttpError, prisma } from "wasp/server";
import type { AdminUpdateUser, GetUserDetail } from "wasp/server/operations";
import * as z from "zod";
import { startMinutesFor } from "../booking/engine";
import { loadSettings } from "../booking/queue";
import { toDateKey, todayKey, type DateKey } from "../booking/time";
import { toMyBoat, type MyBoat } from "../onboarding/operations";
import { profileSchema } from "../onboarding/schemas";
import { audit } from "../server/audit";
import { requireAdmin } from "../server/auth";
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
  } | null;
  boats: MyBoat[];
  today: DateKey;
  bookings: UserBooking[];
};

export const getUserDetail: GetUserDetail<{ userId: string }, UserDetail> =
  async (rawArgs, context) => {
    requireAdmin(context.user);
    const { userId } = ensureArgsSchemaOrThrowHttpError(
      z.object({ userId: z.string() }),
      rawArgs,
    );
    const [u, cranes, settings] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        include: {
          membership: {
            select: { memberNumber: true, status: true, portFee: true },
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
          (b.slotOffset !== null
            ? startMinutesFor(b.block, b.slotOffset)
            : null),
        timeIsFinal: b.assignedStartMinutes !== null,
        createdAt: b.createdAt,
        bookedByOffice: !!b.createdById && b.createdById !== b.customerId,
        cancelledAt: b.cancelledAt,
        cancelledBy:
          b.cancelledById === null
            ? null
            : b.cancelledById === b.customerId
              ? "CUSTOMER"
              : (b.cancelledBy?.fullName ?? b.cancelledBy?.email ?? "—"),
      })),
    };
  };

const updateArgs = profileSchema.extend({
  userId: z.string(),
  email: z.string().trim().toLowerCase().pipe(z.email("validation.emailInvalid")),
  preferredLanguage: z.enum(["da", "en"]),
});

/**
 * Admin edits a customer's name, phone, email and language (e.g. after a
 * phone call). Changing the email also changes the login: the customer logs
 * in with the new address and the same password.
 */
export const adminUpdateUser: AdminUpdateUser<
  z.infer<typeof updateArgs>,
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(updateArgs, rawArgs);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: args.userId },
      include: { auth: { include: { identities: true } } },
    });
    if (!user || user.deletedAt) throw new HttpError(404, "User not found");

    const changes: Record<string, { from: string | null; to: string }> = {};
    for (const key of [
      "fullName",
      "phone",
      "email",
      "preferredLanguage",
    ] as const) {
      if (user[key] !== args[key])
        changes[key] = { from: user[key], to: args[key] };
    }
    if (Object.keys(changes).length === 0) return;

    if (changes.email) {
      const taken = await tx.user.findFirst({
        where: { email: args.email, id: { not: user.id } },
      });
      const takenLogin = await tx.authIdentity.findFirst({
        where: {
          providerName: "email",
          providerUserId: args.email,
          authId: { not: user.auth?.id },
        },
      });
      if (taken || takenLogin)
        throw new HttpError(409, "EMAIL_TAKEN", { code: "EMAIL_TAKEN" });
      // The login identity is keyed by email: move it to the new address.
      if (user.auth)
        await tx.authIdentity.updateMany({
          where: { authId: user.auth.id, providerName: "email" },
          data: { providerUserId: args.email },
        });
    }

    await tx.user.update({
      where: { id: user.id },
      data: {
        fullName: args.fullName,
        phone: args.phone,
        email: args.email,
        preferredLanguage: args.preferredLanguage,
      },
    });
    await audit(tx, {
      actorId: admin.id,
      action: "user.update",
      entityType: "User",
      entityId: user.id,
      data: changes,
    });
  });
};
