// Database side of the slot engine: loading config and mutating a block's
// queue inside a transaction. Every queue change goes through here so the
// rules (lock row, expire holds, compact) are applied the same way everywhere.

import type { Prisma, PrismaClient } from "@prisma/client";
import {
  changeDeadline,
  compact,
  startMinutesFor,
  type BlockShape,
  LIVE_STATUSES,
  type ClosureInput,
  type LiveBooking,
  type FeeRule,
  type Membership,
  type PricingRules,
  type TemplateInput,
} from "./engine";
import { fromDateKey, toDateKey, todayKey, type DateKey } from "./time";

export type Tx = Prisma.TransactionClient;

export async function loadSettings(db: Tx | PrismaClient) {
  const s = await db.settings.findUnique({ where: { id: 1 } });
  if (!s)
    throw new Error("Settings row missing: run the seed or create it in admin");
  return s;
}

export async function loadTemplates(
  db: Tx | PrismaClient,
): Promise<TemplateInput[]> {
  const rows = await db.scheduleTemplate.findMany();
  return rows.map((t) => ({
    craneId: t.craneId,
    weekday: t.weekday,
    period: t.period,
    startMinutes: t.startMinutes,
    endMinutes: t.endMinutes,
    slotMinutes: t.slotMinutes,
    validFrom: t.validFrom ? toDateKey(t.validFrom) : null,
    validUntil: t.validUntil ? toDateKey(t.validUntil) : null,
    isActive: t.isActive,
  }));
}

export async function loadClosures(
  db: Tx | PrismaClient,
  from: Date,
  to: Date,
): Promise<ClosureInput[]> {
  const rows = await db.closure.findMany({
    where: { date: { gte: from, lte: to } },
  });
  return rows.map((c) => ({
    date: toDateKey(c.date),
    craneId: c.craneId,
    period: c.period,
  }));
}

export async function loadPricingRules(
  db: Tx | PrismaClient,
): Promise<PricingRules> {
  const [settings, seasons] = await Promise.all([
    loadSettings(db),
    db.season.findMany(),
  ]);
  return {
    residentExtraLiftOre: settings.residentExtraLiftOre,
    freeLiftsFullPortFee: settings.freeLiftsFullPortFee,
    freeLiftsHalfPortFee: settings.freeLiftsHalfPortFee,
    freeLiftsInOffSeason: settings.freeLiftsInOffSeason,
    seasons: seasons.map((s) => ({
      startMonth: s.startMonth,
      startDay: s.startDay,
      endMonth: s.endMonth,
      endDay: s.endDay,
    })),
  };
}

/** Today's fee rule from settings, or null when the fee check is off. */
export function feeRuleFrom(
  s: Pick<
    Awaited<ReturnType<typeof loadSettings>>,
    | "membershipFeeCheck"
    | "membershipFeeDueMonth"
    | "membershipFeeDueDay"
    | "timeZone"
  >,
  now = new Date(),
): FeeRule | null {
  return s.membershipFeeCheck
    ? {
        dueMonth: s.membershipFeeDueMonth,
        dueDay: s.membershipFeeDueDay,
        today: todayKey(now, s.timeZone),
      }
    : null;
}

/** Database membership row → the engine's Membership. */
export function toMembership(
  m: {
    status: "ACTIVE" | "INACTIVE";
    validUntil: Date | null;
    portFee: "FULL" | "HALF";
    paidYear: number | null;
  },
  feeRule: FeeRule | null,
): Membership {
  return {
    status: m.status,
    validUntil: m.validUntil ? toDateKey(m.validUntil) : null,
    portFee: m.portFee,
    paidYear: m.paidYear,
    feeRule,
  };
}

export async function loadMembership(
  db: Tx | PrismaClient,
  userId: string,
): Promise<Membership | null> {
  const [m, settings] = await Promise.all([
    db.membership.findUnique({ where: { userId } }),
    loadSettings(db),
  ]);
  return m ? toMembership(m, feeRuleFrom(settings)) : null;
}

/**
 * Free lifts the customer has taken (or booked) in a calendar year. Cancelled
 * and expired bookings give the lift back; a no-show uses it up.
 */
export async function freeLiftsUsed(
  db: Tx | PrismaClient,
  customerId: string,
  year: number,
  excludeBookingId?: string,
): Promise<number> {
  return db.booking.count({
    where: {
      customerId,
      freeLift: true,
      status: { in: ["HELD", "CONFIRMED", "COMPLETED", "NO_SHOW"] },
      block: {
        date: {
          gte: fromDateKey(`${year}-01-01`),
          lte: fromDateKey(`${year}-12-31`),
        },
      },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
  });
}

/** Serialise a customer's bookings so two at once can't both take the last free lift. */
export async function lockCustomer(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

/** Bookings that hold a place: live status, offset set, hold not expired. */
export function liveBookingWhere(now: Date): Prisma.BookingWhereInput {
  return {
    status: { in: [...LIVE_STATUSES] },
    slotOffset: { not: null },
    OR: [{ status: { not: "HELD" } }, { holdExpiresAt: { gt: now } }],
  };
}

/** Lock the block row until the transaction ends (serialises queue changes). */
export async function lockBlock(tx: Tx, blockId: string) {
  await tx.$queryRaw`SELECT id FROM "Block" WHERE id = ${blockId} FOR UPDATE`;
}

export async function liveBookings(
  tx: Tx,
  blockId: string,
  now: Date,
): Promise<LiveBooking[]> {
  const rows = await tx.booking.findMany({
    where: { blockId, ...liveBookingWhere(now) },
    select: { id: true, slotOffset: true, slotCount: true },
  });
  return rows.map((b) => ({
    id: b.id,
    slotOffset: b.slotOffset!,
    slotCount: b.slotCount,
  }));
}

/**
 * Expire unpaid holds whose time ran out, then compact the queue if the block
 * isn't locked yet. Call with the block row locked.
 */
export async function tidyBlock(
  tx: Tx,
  block: { id: string; lockedAt: Date | null },
  now: Date,
): Promise<number> {
  const expired = await tx.booking.updateMany({
    where: { blockId: block.id, status: "HELD", holdExpiresAt: { lte: now } },
    data: { status: "EXPIRED", slotOffset: null, paymentStatus: "FAILED" },
  });
  if (!block.lockedAt) await compactBlock(tx, block.id, now);
  return expired.count;
}

/** Renumber live bookings contiguously. Ascending order never collides. */
export async function compactBlock(tx: Tx, blockId: string, now: Date) {
  const moves = compact(await liveBookings(tx, blockId, now));
  for (const m of moves) {
    await tx.booking.update({
      where: { id: m.id },
      data: { slotOffset: m.to },
    });
  }
}

/**
 * Find the block, or create it from the schedule if it doesn't exist yet.
 * Uses INSERT … ON CONFLICT DO NOTHING so concurrent first bookings don't
 * collide on the (date, period, craneId) unique key (Prisma's upsert can).
 * Returns null when the block doesn't exist and isn't scheduled.
 */
export async function ensureBlock(
  tx: Tx,
  key: { date: DateKey; period: "MORNING" | "AFTERNOON"; craneId: string },
  shape: BlockShape | null,
) {
  const where = {
    date_period_craneId: {
      date: fromDateKey(key.date),
      period: key.period,
      craneId: key.craneId,
    },
  };
  const existing = await tx.block.findUnique({ where });
  if (existing || !shape) return existing;

  await tx.$executeRaw`
    INSERT INTO "Block" ("id", "date", "period", "craneId", "startMinutes", "endMinutes", "slotMinutes")
    VALUES (gen_random_uuid()::text, ${key.date}::date, ${key.period}::"Period", ${key.craneId},
            ${shape.startMinutes}, ${shape.endMinutes}, ${shape.slotMinutes})
    ON CONFLICT ("date", "period", "craneId") DO NOTHING`;
  return tx.block.findUnique({ where });
}

/**
 * Freeze a block's queue: final compaction, assign every live booking its
 * exact start time, set lockedAt. Call with the block row locked. Used by the
 * lock job at the change deadline, and by booking operations when someone
 * books (or moves into) a block whose deadline has already passed.
 */
export async function lockQueue<
  B extends {
    id: string;
    lockedAt: Date | null;
    startMinutes: number;
    slotMinutes: number;
  },
>(tx: Tx, block: B, now: Date): Promise<B> {
  if (block.lockedAt) return block;
  await tidyBlock(tx, block, now);
  for (const b of await liveBookings(tx, block.id, now)) {
    await tx.booking.update({
      where: { id: b.id },
      data: { assignedStartMinutes: startMinutesFor(block, b.slotOffset) },
    });
  }
  await tx.block.update({ where: { id: block.id }, data: { lockedAt: now } });
  return { ...block, lockedAt: now };
}

/** Lock the queue if its change deadline has passed. Block row must be locked. */
export async function lockQueueIfDue<
  B extends {
    id: string;
    date: Date;
    lockedAt: Date | null;
    startMinutes: number;
    slotMinutes: number;
  },
>(
  tx: Tx,
  block: B,
  settings: { changeDeadlineHours: number; timeZone: string },
  now: Date,
): Promise<B> {
  if (block.lockedAt) return block;
  const deadline = changeDeadline(
    { date: toDateKey(block.date), startMinutes: block.startMinutes },
    settings.changeDeadlineHours,
    settings.timeZone,
  );
  return now >= deadline ? lockQueue(tx, block, now) : block;
}
