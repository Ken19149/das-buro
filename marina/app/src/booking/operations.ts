import { HttpError, prisma } from "wasp/server";
import type {
  CancelBooking,
  ChangeBooking,
  CreateBooking,
  GetAvailability,
  GetMyBookings,
} from "wasp/server/operations";
import * as z from "zod";
import { requireUser } from "../server/auth";
import { expireCheckoutSession, refundPayment } from "../payment/refunds";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { needsWidth, pickCrane } from "../shared/cranes";
import {
  sendBookingCancelledSoon,
  sendBookingChangedSoon,
  sendBookingConfirmationSoon,
} from "./emails";
import { isAdmin } from "../shared/roles";
import {
  availability,
  changeDeadline,
  isMemberOn,
  unpaidFeeYear,
  nextOffset,
  PERIODS,
  quote,
  scheduledBlock,
  startMinutesFor,
  type Availability,
  type BlockShape,
  type Membership,
  type Period,
  type PricingRules,
} from "./engine";
import {
  liveBookings,
  liveBookingWhere,
  freeLiftsUsed,
  loadClosures,
  loadMembership,
  loadPricingRules,
  loadSettings,
  lockCustomer,
  loadTemplates,
  ensureBlock,
  lockQueueIfDue,
  lockBlock,
  compactBlock,
  tidyBlock,
  type Tx,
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
  | "BOAT_HAS_BOOKING"
  | "NEEDS_WIDTH"
  | "TOO_LATE_TO_CHANGE"
  | "PRICE_DIFFERS";

function bookingError(
  status: number,
  code: BookingErrorCode,
  existing?: ExistingBooking,
): HttpError {
  return new HttpError(status, code, { code, existing });
}

/** The booking a boat already has, for "already booked on … at …". */
export type ExistingBooking = {
  boatName: string;
  date: DateKey;
  period: Period;
  startMinutes: number;
  /** false: the time can still move earlier. */
  timeIsFinal: boolean;
};

/**
 * The boat's upcoming booking (a running unpaid hold counts), if any. Pass
 * `blockId` to look only in that half-day.
 */
async function findExistingBooking(
  db: Tx | typeof prisma,
  boatId: string,
  opts: { now: Date; today: DateKey; blockId?: string; excludeId?: string },
): Promise<ExistingBooking | null> {
  const b = await db.booking.findFirst({
    where: {
      boatId,
      ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}),
      ...(opts.blockId
        ? { blockId: opts.blockId, ...liveBookingWhere(opts.now) }
        : {
            slotOffset: { not: null },
            block: { date: { gte: fromDateKey(opts.today) } },
            OR: [
              { status: "CONFIRMED" },
              { status: "HELD", holdExpiresAt: { gt: opts.now } },
            ],
          }),
    },
    include: { block: true, boat: true },
    orderBy: [{ block: { date: "asc" } }, { block: { startMinutes: "asc" } }],
  });
  if (!b) return null;
  return {
    boatName: b.boat.name,
    date: toDateKey(b.block.date),
    period: b.block.period,
    startMinutes:
      b.assignedStartMinutes ?? startMinutesFor(b.block, b.slotOffset ?? 0),
    timeIsFinal: b.assignedStartMinutes !== null,
  };
}

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const periodSchema = z.enum(["MORNING", "AFTERNOON"]);

/** The boat, if it belongs to the user (staff may load any customer's boat). */
async function loadOwnBoat(
  user: { id: string; role: "CUSTOMER" | "OPERATOR" | "ADMIN" | "OWNER" },
  boatId: string,
) {
  const boat = await prisma.boat.findFirst({
    where: {
      id: boatId,
      archivedAt: null,
      ...(isAdmin(user) ? {} : { ownerId: user.id }),
    },
  });
  if (!boat) throw new HttpError(404, "Boat not found");
  return boat;
}

/** Current price of a lift for this customer on that date. */
async function quoteFor(
  db: Parameters<typeof freeLiftsUsed>[0],
  args: {
    customerId: string;
    date: DateKey;
    crane: { nonResidentPriceOre: number };
    membership: Membership | null;
    rules: PricingRules;
    excludeBookingId?: string;
  },
) {
  const used = args.membership
    ? await freeLiftsUsed(
        db,
        args.customerId,
        Number(args.date.slice(0, 4)),
        args.excludeBookingId,
      )
    : 0;
  return quote({ ...args, freeLiftsUsed: used });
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
  priceOre: number;
  /** The lift would use one of the resident's free lifts. */
  freeLift: boolean;
  periods: Record<
    Period,
    {
      status: Availability;
      bookingsLeft: number;
      startMinutes: number | null;
      endMinutes: number | null;
      /** Where a new booking would land now (it can only move earlier). */
      estimatedStartMinutes: number | null;
    }
  >;
};

export type AvailabilityResult = {
  crane: { name: string } | null;
  /** No crane because the boat's width is missing (older registrations). */
  needsWidth: boolean;
  /** Free lifts left per calendar year shown, for residents. */
  freeLifts: Array<{ year: number; allowance: number; left: number }> | null;
  /** Member whose yearly fee isn't registered for this year (past due). */
  unpaidFeeYear: number | null;
  /** Boats may only have one upcoming booking, and this one has it. */
  existingBooking: ExistingBooking | null;
  today: DateKey;
  changeDeadlineHours: number;
  /** Last day customers can book (Settings.bookingHorizonDays from today). */
  horizonEnd: DateKey;
  days: DayAvailability[];
};

export const getAvailability: GetAvailability<
  z.infer<typeof availabilityArgs>,
  AvailabilityResult
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(availabilityArgs, rawArgs);
  const boat = await loadOwnBoat(user, args.boatId);
  const now = new Date();

  const [settings, cranes] = await Promise.all([
    loadSettings(prisma),
    prisma.crane.findMany(),
  ]);
  const today = todayKey(now, settings.timeZone);
  const crane = pickCrane(boat, cranes);
  if (!crane) {
    return {
      crane: null,
      needsWidth: needsWidth(boat, cranes),
      freeLifts: null,
      unpaidFeeYear: null,
      existingBooking: null,
      today,
      changeDeadlineHours: settings.changeDeadlineHours,
      horizonEnd: addDays(today, settings.bookingHorizonDays),
      days: [],
    };
  }

  const from = args.fromDate < today ? today : args.fromDate;
  const to = addDays(from, args.days - 1);
  const horizonEnd = addDays(today, settings.bookingHorizonDays);

  const [templates, closures, rules, membership, blocks] = await Promise.all([
    loadTemplates(prisma),
    loadClosures(prisma, fromDateKey(from), fromDateKey(to)),
    loadPricingRules(prisma),
    loadMembership(prisma, boat.ownerId),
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

  // Free lifts already used, per calendar year in the range.
  const years = [...new Set([from, to].map((d) => Number(d.slice(0, 4))))];
  const used = new Map<number, number>();
  if (membership)
    for (const y of years)
      used.set(y, await freeLiftsUsed(prisma, boat.ownerId, y));

  const days: DayAvailability[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const q = quote({
      date,
      crane,
      membership,
      freeLiftsUsed: used.get(Number(date.slice(0, 4))) ?? 0,
      rules,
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
      periods[period] = {
        ...a,
        startMinutes: shape?.startMinutes ?? null,
        endMinutes: shape?.endMinutes ?? null,
        estimatedStartMinutes:
          shape && (a.status === "AVAILABLE" || a.status === "FEW_LEFT")
            ? startMinutesFor(shape, nextOffset(live))
            : null,
      };
    }
    days.push({ date, priceOre: q.amountOre, freeLift: q.freeLift, periods });
  }

  return {
    crane: { name: crane.name },
    needsWidth: false,
    freeLifts:
      membership && isMemberOn(from, membership)
        ? years.map((year) => {
            const allowance = rules.freeLiftsPerYear;
            return {
              year,
              allowance,
              left: Math.max(0, allowance - (used.get(year) ?? 0)),
            };
          })
        : null,
    unpaidFeeYear:
      membership?.status === "ACTIVE"
        ? unpaidFeeYear(from, membership) ?? unpaidFeeYear(to, membership)
        : null,
    existingBooking: settings.oneBookingPerBoat
      ? await findExistingBooking(prisma, boat.id, { now, today })
      : null,
    today,
    changeDeadlineHours: settings.changeDeadlineHours,
    horizonEnd,
    days,
  };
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
  const boat = await prisma.boat.findFirst({
    where: { id: args.boatId, ownerId: user.id, archivedAt: null },
  });
  if (!boat) throw new HttpError(404, "Boat not found");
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
    widthCm: number | null;
  };
  date: DateKey;
  period: Period;
  customerNote?: string;
  createdById: string | null;
  /** Booked by staff (phone): confirmed at once, any price is settled at the office. */
  byStaff?: { staffNote?: string };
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

  const cranes = await prisma.crane.findMany();
  const crane = pickCrane(args.boat, cranes);
  if (!crane)
    throw bookingError(
      409,
      needsWidth(args.boat, cranes) ? "NEEDS_WIDTH" : "NO_CRANE",
    );

  const [templates, closures, rules, membership] = await Promise.all([
    loadTemplates(prisma),
    loadClosures(prisma, fromDateKey(args.date), fromDateKey(args.date)),
    loadPricingRules(prisma),
    loadMembership(prisma, args.customerId),
  ]);

  const result = await prisma.$transaction(async (tx) => {
    // Price inside the transaction, with the customer locked, so two
    // bookings at once can't both use the last free lift.
    await lockCustomer(tx, args.customerId);
    if (settings.oneBookingPerBoat) {
      const existing = await findExistingBooking(tx, args.boat.id, {
        now,
        today,
      });
      if (existing) throw bookingError(409, "BOAT_HAS_BOOKING", existing);
    }
    const q = await quoteFor(tx, {
      customerId: args.customerId,
      date: args.date,
      crane,
      membership,
      rules,
    });

    // Get or create the block (snapshot of the template's hours). Safe when
    // many people book the first slot of a block at the same moment.
    const shape = scheduledBlock(
      args.date,
      args.period,
      crane.id,
      templates,
      closures,
    );
    let block = await ensureBlock(
      tx,
      { date: args.date, period: args.period, craneId: crane.id },
      shape,
    );
    if (!block) throw bookingError(409, "NOT_BOOKABLE");
    if (block.status === "CLOSED") throw bookingError(409, "NOT_BOOKABLE");

    await lockBlock(tx, block.id);
    await tidyBlock(tx, block, now);
    // Booking after the change deadline: freeze the queue now, so this
    // booking (and everyone else's) gets an exact time immediately.
    block = await lockQueueIfDue(tx, block, settings, now);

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

    const duplicate = await findExistingBooking(tx, args.boat.id, {
      now,
      today,
      blockId: block.id,
    });
    if (duplicate) throw bookingError(409, "ALREADY_BOOKED", duplicate);

    const slotOffset = nextOffset(live);
    const needsPayment = q.amountOre > 0 && !args.byStaff;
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
        freeLift: q.freeLift,
        paymentStatus: needsPayment
          ? "PENDING"
          : args.byStaff && q.amountOre > 0
            ? "OFFICE"
            : "NOT_REQUIRED",
        customerNote: args.customerNote || null,
        staffNote: args.byStaff?.staffNote || null,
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
          freeLift: q.freeLift,
          byStaff: !!args.byStaff,
        },
      },
    });
    return { bookingId: booking.id, needsPayment, priceOre: q.amountOre };
  });
  if (!result.needsPayment) sendBookingConfirmationSoon(result.bookingId);
  return result;
}

// ---------------------------------------------------------------------------
// cancelBooking
// ---------------------------------------------------------------------------

const cancelArgs = z.object({ bookingId: z.string() });

export const cancelBooking: CancelBooking<
  z.infer<typeof cancelArgs>,
  { refunded: boolean }
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const { bookingId } = ensureArgsSchemaOrThrowHttpError(cancelArgs, rawArgs);
  const now = new Date();
  const settings = await loadSettings(prisma);

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { block: true },
  });
  if (!booking || (booking.customerId !== user.id && !isAdmin(user))) {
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
  // Admins (harbour office) may cancel any time, e.g. for weather or a
  // breakdown, including bookings they made for themselves. Customers only
  // before the deadline.
  const byStaff = isAdmin(user);
  // An unpaid reservation (waiting for payment) can always be dropped: no
  // money has moved, and it frees the place for others sooner.
  const unpaidHold =
    booking.status === "HELD" && booking.paymentStatus !== "PAID";
  if (!byStaff && !unpaidHold && now >= deadline)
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
    if (!booking.block.lockedAt) await compactBlock(tx, booking.blockId, now);
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "booking.cancel",
        entityType: "Booking",
        entityId: booking.id,
        data: { byStaff },
      },
    });
  });

  // Payment side effects, after the place is released.
  if (booking.status === "HELD" && booking.stripeCheckoutSessionId) {
    await expireCheckoutSession(booking.stripeCheckoutSessionId);
  }
  // Refunds: always when staff cancel; for customers per Settings.refundPolicy.
  const refundable =
    booking.paymentStatus === "PAID" &&
    !!booking.stripePaymentIntentId &&
    (byStaff || settings.refundPolicy === "FULL_BEFORE_DEADLINE");
  if (refundable) {
    await refundPayment(
      booking.id,
      booking.stripePaymentIntentId!,
      byStaff ? "cancelled_by_staff" : "cancelled_before_deadline",
    );
  }
  // Confirm the cancellation by email (wording depends on who cancelled).
  // An unpaid hold that is dropped was never confirmed: no email.
  if (booking.status === "CONFIRMED")
    sendBookingCancelledSoon(booking.id, refundable);
  return { refunded: refundable };
};

// ---------------------------------------------------------------------------
// changeBooking: move a confirmed booking to another day/half-day
// ---------------------------------------------------------------------------

const changeArgs = z.object({
  bookingId: z.string(),
  date: dateKeySchema,
  period: periodSchema,
});

/**
 * Keeps the booking (and its payment) and moves it to the end of the target
 * queue. Only allowed before the change deadline, and only when the new day
 * costs the same (otherwise the customer cancels and books again).
 */
export const changeBooking: ChangeBooking<
  z.infer<typeof changeArgs>,
  void
> = async (rawArgs, context) => {
  const user = requireUser(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(changeArgs, rawArgs);
  const now = new Date();
  const settings = await loadSettings(prisma);
  const today = todayKey(now, settings.timeZone);
  const horizonEnd = addDays(today, settings.bookingHorizonDays);

  const booking = await prisma.booking.findUnique({
    where: { id: args.bookingId },
    include: { block: true, boat: true },
  });
  if (!booking || (booking.customerId !== user.id && !isAdmin(user))) {
    throw new HttpError(404, "Booking not found");
  }
  if (booking.status !== "CONFIRMED") throw bookingError(409, "NOT_BOOKABLE");
  const oldDate = toDateKey(booking.block.date);
  if (oldDate === args.date && booking.block.period === args.period) return;
  const deadline = changeDeadline(
    { date: oldDate, startMinutes: booking.block.startMinutes },
    settings.changeDeadlineHours,
    settings.timeZone,
  );
  if (!isAdmin(user) && now >= deadline)
    throw bookingError(409, "TOO_LATE_TO_CHANGE");
  if (args.date < today || args.date > horizonEnd)
    throw bookingError(409, "NOT_BOOKABLE");

  const cranes = await prisma.crane.findMany();
  const crane = pickCrane(booking.boat, cranes);
  if (!crane)
    throw bookingError(
      409,
      needsWidth(booking.boat, cranes) ? "NEEDS_WIDTH" : "NO_CRANE",
    );
  const [templates, closures, rules, membership] = await Promise.all([
    loadTemplates(prisma),
    loadClosures(prisma, fromDateKey(args.date), fromDateKey(args.date)),
    loadPricingRules(prisma),
    loadMembership(prisma, booking.customerId),
  ]);

  await prisma.$transaction(async (tx) => {
    await lockCustomer(tx, booking.customerId);
    const q = await quoteFor(tx, {
      customerId: booking.customerId,
      date: args.date,
      crane,
      membership,
      rules,
      excludeBookingId: booking.id,
    });
    if (q.amountOre !== booking.priceOre)
      throw bookingError(409, "PRICE_DIFFERS");

    const shape = scheduledBlock(
      args.date,
      args.period,
      crane.id,
      templates,
      closures,
    );
    let target = await ensureBlock(
      tx,
      { date: args.date, period: args.period, craneId: crane.id },
      shape,
    );
    if (!target || target.status === "CLOSED")
      throw bookingError(409, "NOT_BOOKABLE");

    // Lock both queues in a fixed order so two concurrent moves can't deadlock.
    for (const id of [booking.blockId, target.id].sort())
      await lockBlock(tx, id);
    await tidyBlock(tx, target, now);
    target = await lockQueueIfDue(tx, target, settings, now);

    const live = await liveBookings(tx, target.id, now);
    const a = availability({
      block: {
        ...pick(target),
        date: args.date,
        period: args.period,
        craneId: crane.id,
      },
      live,
      slotsPerBooking: crane.slotsPerBooking,
      now,
      timeZone: settings.timeZone,
      horizonEnd,
    });
    if (a.status === "FULL") throw bookingError(409, "FULL");
    if (a.status !== "AVAILABLE" && a.status !== "FEW_LEFT")
      throw bookingError(409, "NOT_BOOKABLE");
    const dup = await findExistingBooking(tx, booking.boatId, {
      now,
      today,
      blockId: target.id,
      excludeId: booking.id,
    });
    if (dup) throw bookingError(409, "ALREADY_BOOKED", dup);

    const slotOffset = nextOffset(live);
    await tx.booking.update({
      where: { id: booking.id },
      data: {
        blockId: target.id,
        slotOffset,
        slotCount: crane.slotsPerBooking,
        freeLift: q.freeLift,
        assignedStartMinutes: target.lockedAt
          ? startMinutesFor(target, slotOffset)
          : null,
        timeNotifiedAt: null,
      },
    });
    if (!booking.block.lockedAt) await compactBlock(tx, booking.blockId, now);
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "booking.change",
        entityType: "Booking",
        entityId: booking.id,
        data: {
          from: { date: oldDate, period: booking.block.period },
          to: { date: args.date, period: args.period },
        },
      },
    });
  });
  sendBookingChangedSoon(booking.id);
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
  boatId: string;
  boatName: string;
  craneName: string;
  /** Unpaid booking whose place is still held: show "Pay now". */
  canPay: boolean;
  /** Current place in the queue as a time; can only move earlier until locked. */
  estimatedStartMinutes: number | null;
  /** Exact start time; null until the queue locks at the change deadline. */
  startMinutes: number | null;
  changeDeadline: Date;
  canChange: boolean;
  holdExpiresAt: Date | null;
  canCancel: boolean;
  /** Cancelled by the harbour office (not by the customer). */
  cancelledByOffice: boolean;
  cancelledAt: Date | null;
};

export type MyBookingsResult = {
  today: DateKey;
  refundPolicy: "NONE" | "FULL_BEFORE_DEADLINE";
  officePhone: string | null;
  bookings: MyBooking[];
};

export const getMyBookings: GetMyBookings<void, MyBookingsResult> = async (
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
      // Everything the customer should see, history included. Unpaid holds
      // that ran out (EXPIRED) are left out: they were never real bookings.
      status: {
        in: ["HELD", "CONFIRMED", "COMPLETED", "NO_SHOW", "CANCELLED"],
      },
      OR: [{ status: { not: "HELD" } }, { holdExpiresAt: { gt: now } }],
    },
    include: { block: { include: { crane: true } }, boat: true },
    orderBy: [{ block: { date: "asc" } }, { block: { startMinutes: "asc" } }],
  });

  const bookings = rows.map((b) => {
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
      boatId: b.boatId,
      boatName: b.boat.name,
      craneName: b.block.crane.name,
      canPay:
        b.status === "HELD" &&
        b.paymentStatus === "PENDING" &&
        !!b.holdExpiresAt &&
        b.holdExpiresAt > now,
      estimatedStartMinutes:
        b.slotOffset !== null ? startMinutesFor(b.block, b.slotOffset) : null,
      startMinutes: b.assignedStartMinutes,
      changeDeadline: deadline,
      canChange:
        (b.status === "CONFIRMED" || b.status === "HELD") && now < deadline,
      // Same rule as cancelBooking: unpaid reservations any time.
      canCancel:
        ((b.status === "CONFIRMED" || b.status === "HELD") && now < deadline) ||
        (b.status === "HELD" && b.paymentStatus !== "PAID"),
      holdExpiresAt: b.holdExpiresAt,
      cancelledByOffice:
        b.status === "CANCELLED" &&
        !!b.cancelledById &&
        b.cancelledById !== b.customerId,
      cancelledAt: b.cancelledAt,
    };
  });
  return {
    today,
    refundPolicy: settings.refundPolicy,
    officePhone: settings.contactPhone,
    bookings,
  };
};
