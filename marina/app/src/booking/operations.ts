import { HttpError, prisma } from "wasp/server";
import type {
  CancelBooking,
  CreateBooking,
  GetAvailability,
  GetMyBookings,
} from "wasp/server/operations";
import * as z from "zod";
import { requireUser } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { pickCrane, type CraneSize } from "../shared/cranes";
import { isStaff } from "../shared/roles";
import {
  availability,
  changeDeadline,
  isMemberOn,
  nextOffset,
  PERIODS,
  quote,
  scheduledBlock,
  startMinutesFor,
  type Availability,
  type BlockShape,
  type Period,
} from "./engine";
import {
  liveBookings,
  liveBookingWhere,
  loadClosures,
  loadPricing,
  loadSettings,
  loadTemplates,
  ensureBlock,
  lockBlock,
  compactBlock,
  tidyBlock,
} from "./queue";
import {
  addDays,
  fromDateKey,
  toDateKey,
  todayKey,
  type DateKey,
} from "./time";

// Error codes the client translates (booking.errors.*).
export type BookingErrorCode =
  | "NO_CRANE"
  | "NOT_BOOKABLE"
  | "FULL"
  | "ALREADY_BOOKED"
  | "NO_PRICE"
  | "TOO_LATE_TO_CHANGE";

function bookingError(status: number, code: BookingErrorCode): HttpError {
  return new HttpError(status, code, { code });
}

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const periodSchema = z.enum(["MORNING", "AFTERNOON"]);

async function loadOwnBoat(userId: string, boatId: string) {
  const boat = await prisma.boat.findFirst({
    where: { id: boatId, ownerId: userId, archivedAt: null },
  });
  if (!boat) throw new HttpError(404, "Boat not found");
  return boat;
}

async function memberStatusFor(userId: string) {
  const m = await prisma.membership.findUnique({ where: { userId } });
  return m
    ? {
        status: m.status,
        validUntil: m.validUntil ? toDateKey(m.validUntil) : null,
      }
    : null;
}

// ---------------------------------------------------------------------------
// getAvailability: what the customer sees when choosing a day
// ---------------------------------------------------------------------------

const availabilityArgs = z.object({
  boatId: z.string(),
  fromDate: dateKeySchema,
  days: z.number().int().min(1).max(42),
});

export type DayAvailability = {
  date: DateKey;
  priceOre: number | null; // null = no price configured
  periods: Record<
    Period,
    { status: Availability; bookingsLeft: number; startMinutes: number | null }
  >;
};

export type AvailabilityResult = {
  crane: { name: string; size: CraneSize } | null;
  today: DateKey;
  days: DayAvailability[];
};

export const getAvailability: GetAvailability<
  z.infer<typeof availabilityArgs>,
  AvailabilityResult
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(availabilityArgs, rawArgs);
  const boat = await loadOwnBoat(user.id, args.boatId);
  const now = new Date();

  const [settings, cranes] = await Promise.all([
    loadSettings(prisma),
    prisma.crane.findMany(),
  ]);
  const today = todayKey(now, settings.timeZone);
  const crane = pickCrane(boat, cranes);
  if (!crane) return { crane: null, today, days: [] };

  const from = args.fromDate < today ? today : args.fromDate;
  const to = addDays(from, args.days - 1);
  const horizonEnd = addDays(today, settings.bookingHorizonDays);

  const [templates, closures, pricing, membership, blocks] = await Promise.all([
    loadTemplates(prisma),
    loadClosures(prisma, fromDateKey(from), fromDateKey(to)),
    loadPricing(prisma),
    memberStatusFor(user.id),
    prisma.block.findMany({
      where: {
        craneId: crane.id,
        date: { gte: fromDateKey(from), lte: fromDateKey(to) },
      },
      include: {
        bookings: {
          where: liveBookingWhere(now),
          select: { id: true, slotOffset: true, slotCount: true },
        },
      },
    }),
  ]);
  const blockByKey = new Map(
    blocks.map((b) => [`${toDateKey(b.date)}|${b.period}`, b]),
  );

  const days: DayAvailability[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const q = quote({
      date,
      craneSize: crane.size,
      isMember: isMemberOn(date, membership),
      ...pricing,
    });
    const periods = {} as DayAvailability["periods"];
    for (const period of PERIODS) {
      const existing = blockByKey.get(`${date}|${period}`);
      const shape: BlockShape | null = existing
        ? { date, period, craneId: crane.id, ...pick(existing) }
        : scheduledBlock(date, period, crane.id, templates, closures);
      const live = (existing?.bookings ?? []).map((b) => ({
        id: b.id,
        slotOffset: b.slotOffset!,
        slotCount: b.slotCount,
      }));
      const a = availability({
        block: shape,
        blockStatus: existing?.status,
        live,
        slotsPerBooking: crane.slotsPerBooking,
        now,
        timeZone: settings.timeZone,
        horizonEnd,
      });
      periods[period] = { ...a, startMinutes: shape?.startMinutes ?? null };
    }
    days.push({ date, priceOre: q?.amountOre ?? null, periods });
  }

  return { crane: { name: crane.name, size: crane.size }, today, days };
};

function pick(b: {
  startMinutes: number;
  endMinutes: number;
  slotMinutes: number;
}) {
  return {
    startMinutes: b.startMinutes,
    endMinutes: b.endMinutes,
    slotMinutes: b.slotMinutes,
  };
}

// ---------------------------------------------------------------------------
// createBooking
// ---------------------------------------------------------------------------

const createArgs = z.object({
  boatId: z.string(),
  date: dateKeySchema,
  period: periodSchema,
  customerNote: z.string().trim().max(500).optional(),
});

export type CreateBookingResult = {
  bookingId: string;
  needsPayment: boolean;
  priceOre: number;
};

export const createBooking: CreateBooking<
  z.infer<typeof createArgs>,
  CreateBookingResult
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(createArgs, rawArgs);
  const boat = await loadOwnBoat(user.id, args.boatId);
  return placeBooking({
    customerId: user.id,
    boat,
    ...args,
    createdById: null,
  });
};

/** Shared by customer booking and (later) staff booking on someone's behalf. */
export async function placeBooking(args: {
  customerId: string;
  boat: {
    id: string;
    weightKg: number;
    lengthCm: number;
    craneSizeOverride: CraneSize | null;
  };
  date: DateKey;
  period: Period;
  customerNote?: string;
  createdById: string | null;
}): Promise<CreateBookingResult> {
  const now = new Date();
  const settings = await loadSettings(prisma);
  const today = todayKey(now, settings.timeZone);
  if (
    args.date < today ||
    args.date > addDays(today, settings.bookingHorizonDays)
  ) {
    throw bookingError(409, "NOT_BOOKABLE");
  }

  const crane = pickCrane(args.boat, await prisma.crane.findMany());
  if (!crane) throw bookingError(409, "NO_CRANE");

  const [templates, closures, pricing, membership] = await Promise.all([
    loadTemplates(prisma),
    loadClosures(prisma, fromDateKey(args.date), fromDateKey(args.date)),
    loadPricing(prisma),
    memberStatusFor(args.customerId),
  ]);
  const q = quote({
    date: args.date,
    craneSize: crane.size,
    isMember: isMemberOn(args.date, membership),
    ...pricing,
  });
  if (!q) throw bookingError(409, "NO_PRICE");

  return prisma.$transaction(async (tx) => {
    // Get or create the block (snapshot of the template's hours). Safe when
    // many people book the first slot of a block at the same moment.
    const shape = scheduledBlock(
      args.date,
      args.period,
      crane.id,
      templates,
      closures,
    );
    const block = await ensureBlock(
      tx,
      { date: args.date, period: args.period, craneId: crane.id },
      shape,
    );
    if (!block) throw bookingError(409, "NOT_BOOKABLE");
    if (block.status === "CLOSED") throw bookingError(409, "NOT_BOOKABLE");

    await lockBlock(tx, block.id);
    await tidyBlock(tx, block, now);

    const blockShape = {
      ...pick(block),
      date: args.date,
      period: args.period,
      craneId: crane.id,
    };
    const live = await liveBookings(tx, block.id, now);
    const a = availability({
      block: blockShape,
      live,
      slotsPerBooking: crane.slotsPerBooking,
      now,
      timeZone: settings.timeZone,
      horizonEnd: addDays(today, settings.bookingHorizonDays),
    });
    if (a.status === "FULL") throw bookingError(409, "FULL");
    if (a.status !== "AVAILABLE" && a.status !== "FEW_LEFT")
      throw bookingError(409, "NOT_BOOKABLE");

    const duplicate = await tx.booking.findFirst({
      where: {
        blockId: block.id,
        boatId: args.boat.id,
        ...liveBookingWhere(now),
      },
    });
    if (duplicate) throw bookingError(409, "ALREADY_BOOKED");

    const slotOffset = nextOffset(live);
    const needsPayment = q.amountOre > 0;
    const booking = await tx.booking.create({
      data: {
        blockId: block.id,
        slotOffset,
        slotCount: crane.slotsPerBooking,
        customerId: args.customerId,
        boatId: args.boat.id,
        status: needsPayment ? "HELD" : "CONFIRMED",
        holdExpiresAt: needsPayment
          ? new Date(now.getTime() + settings.holdMinutes * 60_000)
          : null,
        // Booked after the deadline: the queue is frozen, so the time is final now.
        assignedStartMinutes: block.lockedAt
          ? startMinutesFor(block, slotOffset)
          : null,
        customerType: q.customerType,
        seasonType: q.seasonType,
        priceOre: q.amountOre,
        paymentStatus: needsPayment ? "PENDING" : "NOT_REQUIRED",
        customerNote: args.customerNote || null,
        createdById: args.createdById,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: args.createdById ?? args.customerId,
        action: "booking.create",
        entityType: "Booking",
        entityId: booking.id,
        data: {
          date: args.date,
          period: args.period,
          crane: crane.name,
          slotOffset,
          priceOre: q.amountOre,
        },
      },
    });
    return { bookingId: booking.id, needsPayment, priceOre: q.amountOre };
  });
}

// ---------------------------------------------------------------------------
// cancelBooking
// ---------------------------------------------------------------------------

const cancelArgs = z.object({ bookingId: z.string() });

export const cancelBooking: CancelBooking<
  z.infer<typeof cancelArgs>,
  void
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { bookingId } = ensureArgsSchemaOrThrowHttpError(cancelArgs, rawArgs);
  const now = new Date();
  const settings = await loadSettings(prisma);

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { block: true },
  });
  if (!booking || (booking.customerId !== user.id && !isStaff(user))) {
    throw new HttpError(404, "Booking not found");
  }
  if (booking.status !== "CONFIRMED" && booking.status !== "HELD") {
    throw new HttpError(409, "Booking can't be cancelled");
  }
  const deadline = changeDeadline(
    {
      date: toDateKey(booking.block.date),
      startMinutes: booking.block.startMinutes,
    },
    settings.changeDeadlineHours,
    settings.timeZone,
  );
  // Staff may cancel any time (e.g. weather); customers only before the deadline.
  if (!isStaff(user) && now >= deadline)
    throw bookingError(409, "TOO_LATE_TO_CHANGE");

  await prisma.$transaction(async (tx) => {
    await lockBlock(tx, booking.blockId);
    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: "CANCELLED",
        slotOffset: null,
        cancelledAt: now,
        cancelledById: user.id,
      },
    });
    // TODO(payments): refund according to settings.refundPolicy when PAID.
    if (!booking.block.lockedAt) await compactBlock(tx, booking.blockId, now);
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "booking.cancel",
        entityType: "Booking",
        entityId: booking.id,
        data: { byStaff: isStaff(user) && booking.customerId !== user.id },
      },
    });
  });
};

// ---------------------------------------------------------------------------
// getMyBookings
// ---------------------------------------------------------------------------

export type MyBooking = {
  id: string;
  date: DateKey;
  period: Period;
  status: string;
  paymentStatus: string;
  priceOre: number;
  boatName: string;
  craneName: string;
  craneSize: CraneSize;
  /** Exact start time; null until the queue locks at the change deadline. */
  startMinutes: number | null;
  changeDeadline: Date;
  canChange: boolean;
  holdExpiresAt: Date | null;
};

export const getMyBookings: GetMyBookings<void, MyBooking[]> = async (
  _args,
  context,
) => {
  const user = requireUser(context.user);
  const now = new Date();
  const settings = await loadSettings(prisma);
  const today = todayKey(now, settings.timeZone);

  const rows = await prisma.booking.findMany({
    where: {
      customerId: user.id,
      status: { in: ["HELD", "CONFIRMED", "COMPLETED", "NO_SHOW"] },
      block: { date: { gte: fromDateKey(addDays(today, -30)) } },
      OR: [{ status: { not: "HELD" } }, { holdExpiresAt: { gt: now } }],
    },
    include: { block: { include: { crane: true } }, boat: true },
    orderBy: [{ block: { date: "asc" } }, { block: { startMinutes: "asc" } }],
  });

  return rows.map((b) => {
    const date = toDateKey(b.block.date);
    const deadline = changeDeadline(
      { date, startMinutes: b.block.startMinutes },
      settings.changeDeadlineHours,
      settings.timeZone,
    );
    return {
      id: b.id,
      date,
      period: b.block.period,
      status: b.status,
      paymentStatus: b.paymentStatus,
      priceOre: b.priceOre,
      boatName: b.boat.name,
      craneName: b.block.crane.name,
      craneSize: b.block.crane.size,
      startMinutes: b.assignedStartMinutes,
      changeDeadline: deadline,
      canChange:
        (b.status === "CONFIRMED" || b.status === "HELD") && now < deadline,
      holdExpiresAt: b.holdExpiresAt,
    };
  });
};
