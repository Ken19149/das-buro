// Admin-only settings: cranes and users' memberships.
import { HttpError, prisma } from "wasp/server";
import type {
  GetCranes,
  RemoveCrane,
  SaveCrane,
  SaveWeightOptions,
  SetMembershipPaidYear,
  SetUserMembership,
} from "wasp/server/operations";
import * as z from "zod";
import { loadSettings } from "../booking/queue";
import { fromDateKey, todayKey } from "../booking/time";
import { audit } from "../server/audit";
import { requireAdmin } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

// ---------------------------------------------------------------------------
// Cranes
// ---------------------------------------------------------------------------

export type CraneRow = {
  id: string;
  name: string;
  maxBoatWeightKg: number;
  maxBoatWidthCm: number | null;
  maxBoatLengthCm: number | null;
  nonResidentPriceOre: number;
  slotsPerBooking: number;
  isActive: boolean;
  sortOrder: number;
  scheduleCount: number; // weekly opening-hour entries
  futureBookings: number;
};

export const getCranes: GetCranes<void, CraneRow[]> = async (
  _args,
  context,
) => {
  requireAdmin(context.user);
  const cranes = await prisma.crane.findMany({
    where: { archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { templates: true } } },
  });
  const today = new Date(
    new Date().toISOString().slice(0, 10) + "T00:00:00.000Z",
  );
  const future = await prisma.booking.groupBy({
    by: ["blockId"],
    where: {
      status: { in: ["HELD", "CONFIRMED"] },
      block: { date: { gte: today } },
    },
    _count: { _all: true },
  });
  const blocks = await prisma.block.findMany({
    where: { id: { in: future.map((f) => f.blockId) } },
    select: { id: true, craneId: true },
  });
  const perCrane = new Map<string, number>();
  for (const f of future) {
    const craneId = blocks.find((b) => b.id === f.blockId)?.craneId;
    if (craneId)
      perCrane.set(craneId, (perCrane.get(craneId) ?? 0) + f._count._all);
  }
  return cranes.map((c) => ({
    id: c.id,
    name: c.name,
    maxBoatWeightKg: c.maxBoatWeightKg,
    maxBoatWidthCm: c.maxBoatWidthCm,
    maxBoatLengthCm: c.maxBoatLengthCm,
    nonResidentPriceOre: c.nonResidentPriceOre,
    slotsPerBooking: c.slotsPerBooking,
    isActive: c.isActive,
    sortOrder: c.sortOrder,
    scheduleCount: c._count.templates,
    futureBookings: perCrane.get(c.id) ?? 0,
  }));
};

const craneSchema = z.object({
  id: z.string().optional(), // absent = create
  name: z.string().trim().min(1).max(60),
  maxBoatWeightKg: z.number().int().min(100).max(100_000),
  maxBoatWidthCm: z.number().int().min(50).max(2_000).nullable(),
  maxBoatLengthCm: z.number().int().min(100).max(5_000).nullable(),
  nonResidentPriceOre: z.number().int().min(0).max(10_000_000),
  slotsPerBooking: z.number().int().min(1).max(8),
  isActive: z.boolean(),
  /** New crane only: copy the weekly opening hours of this crane. */
  copyScheduleFrom: z.string().optional(),
});

/**
 * Create or update a crane. Changing limits only affects which crane future
 * bookings get; existing bookings stay on their crane. A new crane needs
 * opening hours to be bookable, so it can copy them from an existing crane.
 */
export const saveCrane: SaveCrane<
  z.infer<typeof craneSchema>,
  { id: string }
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { id, copyScheduleFrom, ...data } = ensureArgsSchemaOrThrowHttpError(
    craneSchema,
    rawArgs,
  );

  return prisma.$transaction(async (tx) => {
    let craneId: string;
    if (id) {
      const kept = await tx.crane.updateMany({
        where: { id, archivedAt: null },
        data,
      });
      if (kept.count === 0) throw new HttpError(404, "Crane not found");
      craneId = id;
    } else {
      const maxSort = await tx.crane.aggregate({ _max: { sortOrder: true } });
      const crane = await tx.crane.create({
        data: { ...data, sortOrder: (maxSort._max.sortOrder ?? 0) + 1 },
      });
      craneId = crane.id;
      if (copyScheduleFrom) {
        const templates = await tx.scheduleTemplate.findMany({
          where: { craneId: copyScheduleFrom },
        });
        await tx.scheduleTemplate.createMany({
          data: templates.map(({ id: _id, craneId: _c, ...t }) => ({
            ...t,
            craneId: crane.id,
          })),
        });
      }
    }
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: id ? "crane.update" : "crane.create",
        entityType: "Crane",
        entityId: craneId,
        data: { ...data, copyScheduleFrom: copyScheduleFrom ?? null },
      },
    });
    return { id: craneId };
  });
};

/**
 * Remove a crane. Refused while it has upcoming bookings. A crane with past
 * bookings is only hidden, so the history stays; otherwise it is deleted.
 */
export const removeCrane: RemoveCrane<{ id: string }, void> = async (
  rawArgs,
  context,
) => {
  const admin = requireAdmin(context.user);
  const { id } = ensureArgsSchemaOrThrowHttpError(
    z.object({ id: z.string() }),
    rawArgs,
  );
  const settings = await loadSettings(prisma);
  const today = todayKey(new Date(), settings.timeZone);
  await prisma.$transaction(async (tx) => {
    // Bookings lock their half-day (and a new half-day locks its crane), so
    // none can slip in while we look.
    await tx.$queryRaw`SELECT 1 FROM "Crane" WHERE id = ${id} FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM "Block" WHERE "craneId" = ${id} AND date >= ${fromDateKey(
      today,
    )} FOR UPDATE`;
    const crane = await tx.crane.findFirst({ where: { id, archivedAt: null } });
    if (!crane) throw new HttpError(404, "Crane not found");
    const blocks = { craneId: id };
    // Places held by an unpaid booking count until they have run out.
    const upcoming = await tx.booking.count({
      where: {
        block: { ...blocks, date: { gte: fromDateKey(today) } },
        OR: [
          { status: "CONFIRMED" },
          { status: "HELD", holdExpiresAt: { gt: new Date() } },
        ],
      },
    });
    if (upcoming > 0)
      throw new HttpError(409, "HAS_UPCOMING_BOOKINGS", {
        code: "HAS_UPCOMING_BOOKINGS",
        count: upcoming,
      });
    const used = await tx.booking.count({ where: { block: blocks } });
    await tx.scheduleTemplate.deleteMany({ where: { craneId: id } });
    if (used > 0) {
      await tx.crane.update({
        where: { id },
        data: { archivedAt: new Date(), isActive: false },
      });
    } else {
      await tx.block.deleteMany({ where: blocks });
      await tx.closure.deleteMany({ where: { craneId: id } });
      await tx.crane.delete({ where: { id } });
    }
    await audit(tx, {
      actorId: admin.id,
      action: "crane.remove",
      entityType: "Crane",
      entityId: id,
      data: { name: crane.name },
    });
  });
};

// ---------------------------------------------------------------------------
// Weight choices in the boat form
// ---------------------------------------------------------------------------

const weightArgs = z.object({
  /** Upper limits in kg; nothing above the last one can be chosen. */
  weightOptionsKg: z
    .array(z.number().int().min(100).max(100_000))
    .min(1)
    .max(12),
});

/**
 * The office sets the weight choices owners pick from (e.g. to match the
 * cradle sizes). Boats keep the weight they were saved with; only new
 * choices change.
 */
export const saveWeightOptions: SaveWeightOptions<
  z.infer<typeof weightArgs>,
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(weightArgs, rawArgs);
  const weightOptionsKg = [...new Set(args.weightOptionsKg)].sort(
    (a, b) => a - b,
  );
  await prisma.$transaction(async (tx) => {
    const before = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
    await tx.settings.update({ where: { id: 1 }, data: { weightOptionsKg } });
    await audit(tx, {
      actorId: admin.id,
      action: "pricing.update",
      entityType: "Settings",
      entityId: "1",
      data: {
        weightOptionsKg: { from: before.weightOptionsKg, to: weightOptionsKg },
      },
    });
  });
};

const membershipArgs = z.object({
  userId: z.string(),
  /** Member number to link; null removes the user's membership link. */
  memberNumber: z.string().trim().max(20).nullable(),
});

/**
 * Link a user to a member-list record (creating a manual record if the number
 * isn't on the list yet), or unlink them. Pending claims are closed.
 */
export const setUserMembership: SetUserMembership<
  z.infer<typeof membershipArgs>,
  { memberNumber: string | null }
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { userId, memberNumber } = ensureArgsSchemaOrThrowHttpError(
    membershipArgs,
    rawArgs,
  );

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");

    await tx.membership.updateMany({
      where: {
        userId,
        ...(memberNumber ? { memberNumber: { not: memberNumber } } : {}),
      },
      data: { userId: null, linkedAt: null },
    });

    if (memberNumber) {
      const existing = await tx.membership.findUnique({
        where: { memberNumber },
      });
      if (existing?.userId && existing.userId !== userId) {
        throw new HttpError(409, "MEMBER_ALREADY_LINKED", {
          code: "MEMBER_ALREADY_LINKED",
        });
      }
      if (existing) {
        await tx.membership.update({
          where: { id: existing.id },
          data: { userId, linkedAt: new Date(), status: "ACTIVE" },
        });
      } else {
        await tx.membership.create({
          data: {
            memberNumber,
            fullName: user.fullName ?? user.email ?? "—",
            email: user.email,
            phone: user.phone,
            status: "ACTIVE",
            source: "MANUAL",
            // The office adds people who are members now, i.e. have paid.
            paidYear: new Date().getFullYear(),
            userId,
            linkedAt: new Date(),
          },
        });
      }
    }

    await tx.membershipClaim.updateMany({
      where: { userId, status: "PENDING" },
      data: {
        status: memberNumber ? "APPROVED" : "REJECTED",
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    // No longer a member: nothing to check a fee payment against.
    if (!memberNumber)
      await tx.feeClaim.updateMany({
        where: { userId, status: "PENDING" },
        data: {
          status: "REJECTED",
          reviewedById: admin.id,
          reviewedAt: new Date(),
        },
      });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: memberNumber ? "membership.set" : "membership.remove",
        entityType: "User",
        entityId: userId,
        data: { memberNumber },
      },
    });
    return { memberNumber };
  });
};

const paidYearArgs = z.object({
  userId: z.string(),
  /** Last year the fee is paid for; null = nothing registered. */
  paidYear: z.number().int().min(2000).max(2100).nullable(),
});

/** Register (or undo) the yearly membership fee payment. */
export const setMembershipPaidYear: SetMembershipPaidYear<
  z.infer<typeof paidYearArgs>,
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { userId, paidYear } = ensureArgsSchemaOrThrowHttpError(
    paidYearArgs,
    rawArgs,
  );
  await prisma.$transaction(async (tx) => {
    const m = await tx.membership.findUnique({ where: { userId } });
    if (!m) throw new HttpError(404, "Membership not found");
    await tx.membership.update({ where: { id: m.id }, data: { paidYear } });
    // Registering the payment also answers the customer's "I have paid".
    if (paidYear !== null)
      await tx.feeClaim.updateMany({
        where: { userId, status: "PENDING", year: { lte: paidYear } },
        data: {
          status: "APPROVED",
          reviewedById: admin.id,
          reviewedAt: new Date(),
        },
      });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "membership.paid",
        entityType: "User",
        entityId: userId,
        data: {
          memberNumber: m.memberNumber,
          paidYear: { from: m.paidYear, to: paidYear },
        },
      },
    });
  });
};
