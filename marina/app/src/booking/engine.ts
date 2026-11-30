// The slot engine: pure functions, no database access. Server operations and
// jobs load data, call these, and write the results.
//
// Model recap (see README): a Block is one crane's morning or afternoon on a
// date. A booking is a position in the block's queue, counted in slots
// (`slotOffset`), and may take several slots (`slotCount`). Start time =
// block start + slotOffset × slotMinutes. Until the block locks (change
// deadline), cancellations compact the queue so there are no gaps.

import { isoWeekday, localToUtc, type DateKey } from "./time";

export type Period = "MORNING" | "AFTERNOON";
export const PERIODS: Period[] = ["MORNING", "AFTERNOON"];

// --- Schedule ----------------------------------------------------------------

export type TemplateInput = {
  craneId: string;
  weekday: number;
  period: Period;
  startMinutes: number;
  endMinutes: number;
  slotMinutes: number;
  validFrom: DateKey | null;
  validUntil: DateKey | null;
  isActive: boolean;
};

export type ClosureInput = {
  date: DateKey;
  craneId: string | null; // null = all cranes
  period: Period | null; // null = whole day
};

export type BlockShape = {
  date: DateKey;
  period: Period;
  craneId: string;
  startMinutes: number;
  endMinutes: number;
  slotMinutes: number;
};

/** The template that applies to a crane/date/period, if any (and not closed). */
export function scheduledBlock(
  date: DateKey,
  period: Period,
  craneId: string,
  templates: TemplateInput[],
  closures: ClosureInput[],
): BlockShape | null {
  const closed = closures.some(
    (c) =>
      c.date === date &&
      (c.craneId === null || c.craneId === craneId) &&
      (c.period === null || c.period === period),
  );
  if (closed) return null;

  const weekday = isoWeekday(date);
  const t = templates.find(
    (t) =>
      t.isActive &&
      t.craneId === craneId &&
      t.weekday === weekday &&
      t.period === period &&
      (t.validFrom === null || t.validFrom <= date) &&
      (t.validUntil === null || date <= t.validUntil),
  );
  if (!t) return null;
  return {
    date,
    period,
    craneId,
    startMinutes: t.startMinutes,
    endMinutes: t.endMinutes,
    slotMinutes: t.slotMinutes,
  };
}

export function capacitySlots(block: {
  startMinutes: number;
  endMinutes: number;
  slotMinutes: number;
}): number {
  return Math.max(
    0,
    Math.floor((block.endMinutes - block.startMinutes) / block.slotMinutes),
  );
}

// --- Queue -------------------------------------------------------------------

export type LiveBooking = { id: string; slotOffset: number; slotCount: number };

/** Statuses that occupy a place in the queue. */
export const LIVE_STATUSES = [
  "HELD",
  "CONFIRMED",
  "COMPLETED",
  "NO_SHOW",
] as const;

/** First free slot at the end of the queue. */
export function nextOffset(live: LiveBooking[]): number {
  return live.reduce((max, b) => Math.max(max, b.slotOffset + b.slotCount), 0);
}

export function remainingSlots(capacity: number, live: LiveBooking[]): number {
  return Math.max(0, capacity - nextOffset(live));
}

/**
 * Close gaps: keep the order, renumber offsets contiguously from 0.
 * Returns only the bookings whose offset changes.
 */
export function compact(
  live: LiveBooking[],
): Array<{ id: string; from: number; to: number }> {
  const sorted = [...live].sort((a, b) => a.slotOffset - b.slotOffset);
  const moves: Array<{ id: string; from: number; to: number }> = [];
  let cursor = 0;
  for (const b of sorted) {
    if (b.slotOffset !== cursor)
      moves.push({ id: b.id, from: b.slotOffset, to: cursor });
    cursor += b.slotCount;
  }
  return moves;
}

export function startMinutesFor(
  block: { startMinutes: number; slotMinutes: number },
  slotOffset: number,
): number {
  return block.startMinutes + slotOffset * block.slotMinutes;
}

// --- Deadlines ---------------------------------------------------------------

/** When the block starts, as a real instant. */
export function blockStartsAt(
  block: { date: DateKey; startMinutes: number },
  timeZone: string,
): Date {
  return localToUtc(block.date, block.startMinutes, timeZone);
}

/**
 * Change deadline: customers can change/cancel until this moment, and the
 * queue gets locked and exact times sent out at this moment.
 */
export function changeDeadline(
  block: { date: DateKey; startMinutes: number },
  deadlineHours: number,
  timeZone: string,
): Date {
  return new Date(
    blockStartsAt(block, timeZone).getTime() - deadlineHours * 3600_000,
  );
}

// --- Availability ------------------------------------------------------------

export type Availability =
  | "AVAILABLE"
  | "FEW_LEFT" // ≤ FEW_LEFT_THRESHOLD bookings left
  | "FULL"
  | "CLOSED" // no schedule or closed day
  | "PAST"; // already started, or outside the booking horizon

export const FEW_LEFT_THRESHOLD = 2;

export function availability(args: {
  block: BlockShape | null;
  blockStatus?: "OPEN" | "CLOSED";
  live: LiveBooking[];
  slotsPerBooking: number;
  now: Date;
  timeZone: string;
  horizonEnd: DateKey;
}): { status: Availability; bookingsLeft: number } {
  const { block, live, slotsPerBooking, now, timeZone, horizonEnd } = args;
  if (!block || args.blockStatus === "CLOSED")
    return { status: "CLOSED", bookingsLeft: 0 };
  if (block.date > horizonEnd || blockStartsAt(block, timeZone) <= now) {
    return { status: "PAST", bookingsLeft: 0 };
  }
  const left = Math.floor(
    remainingSlots(capacitySlots(block), live) / slotsPerBooking,
  );
  if (left <= 0) return { status: "FULL", bookingsLeft: 0 };
  return {
    status: left <= FEW_LEFT_THRESHOLD ? "FEW_LEFT" : "AVAILABLE",
    bookingsLeft: left,
  };
}

// --- Pricing -----------------------------------------------------------------
// From the marina's tariff sheet: residents ("hjemmehørende", i.e. members who
// pay the port fee) get a number of free lifts per calendar year depending on
// full or half port fee; further lifts cost the resident extra-lift price.
// Non-residents pay the crane's own price. All numbers live in Settings/Crane.

/** A lifting season, repeating every year. Inclusive; may wrap the new year. */
export type SeasonInput = {
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
};

/** MAIN inside any lifting season, OFF otherwise. */
export function seasonTypeFor(
  date: DateKey,
  seasons: SeasonInput[],
): "MAIN" | "OFF" {
  const md = Number(date.slice(5, 7)) * 100 + Number(date.slice(8, 10));
  const inside = seasons.some((s) => {
    const start = s.startMonth * 100 + s.startDay;
    const end = s.endMonth * 100 + s.endDay;
    return start <= end ? md >= start && md <= end : md >= start || md <= end;
  });
  return inside ? "MAIN" : "OFF";
}

/**
 * Yearly membership fee check (Settings.membershipFeeCheck): a membership not
 * paid for a year stops counting for dates in that year once the year's due
 * date has passed. `today` decides whether the due date has passed.
 */
export type FeeRule = { dueMonth: number; dueDay: number; today: DateKey };

export type Membership = {
  status: "ACTIVE" | "INACTIVE";
  validUntil: DateKey | null;
  portFee: "FULL" | "HALF";
  /** Last year the fee is registered as paid. */
  paidYear?: number | null;
  /** null/absent = no fee check. */
  feeRule?: FeeRule | null;
};

/** The year's fee due date as a DateKey (29 Feb → 28 Feb in common years). */
export function feeDueDate(
  year: number,
  rule: Pick<FeeRule, "dueMonth" | "dueDay">,
) {
  const lastDay = new Date(Date.UTC(year, rule.dueMonth, 0)).getUTCDate();
  const day = Math.min(rule.dueDay, lastDay);
  return `${year}-${String(rule.dueMonth).padStart(2, "0")}-${String(
    day,
  ).padStart(2, "0")}` as DateKey;
}

/**
 * The year whose unpaid fee stops the membership counting on `date`, or null
 * when the fee isn't what's in the way (paid, still time to pay, no check).
 */
export function unpaidFeeYear(
  date: DateKey,
  membership: Pick<Membership, "paidYear" | "feeRule">,
): number | null {
  const rule = membership.feeRule;
  if (!rule) return null;
  const year = Number(date.slice(0, 4));
  if ((membership.paidYear ?? 0) >= year) return null;
  return rule.today < feeDueDate(year, rule) ? null : year;
}

/** Member on that date: active, valid through the date, and fee paid in time. */
export function isMemberOn(
  date: DateKey,
  membership: Pick<
    Membership,
    "status" | "validUntil" | "paidYear" | "feeRule"
  > | null,
): boolean {
  return (
    !!membership &&
    membership.status === "ACTIVE" &&
    (membership.validUntil === null || date <= membership.validUntil) &&
    unpaidFeeYear(date, membership) === null
  );
}

export type PricingRules = {
  residentExtraLiftOre: number;
  freeLiftsFullPortFee: number;
  freeLiftsHalfPortFee: number;
  freeLiftsInOffSeason: boolean;
  seasons: SeasonInput[];
};

export function freeLiftsPerYear(
  portFee: "FULL" | "HALF",
  rules: Pick<PricingRules, "freeLiftsFullPortFee" | "freeLiftsHalfPortFee">,
): number {
  return portFee === "FULL"
    ? rules.freeLiftsFullPortFee
    : rules.freeLiftsHalfPortFee;
}

export type Quote = {
  seasonType: "MAIN" | "OFF";
  customerType: "MEMBER" | "NON_MEMBER";
  amountOre: number;
  freeLift: boolean;
};

/**
 * Price of one lift. `freeLiftsUsed` = the customer's free lifts already
 * taken in the booking date's calendar year (excluding the booking being
 * priced, when moving one).
 */
export function quote(args: {
  date: DateKey;
  crane: { nonResidentPriceOre: number };
  membership: Membership | null;
  freeLiftsUsed: number;
  rules: PricingRules;
}): Quote {
  const seasonType = seasonTypeFor(args.date, args.rules.seasons);
  if (!args.membership || !isMemberOn(args.date, args.membership)) {
    return {
      seasonType,
      customerType: "NON_MEMBER",
      amountOre: args.crane.nonResidentPriceOre,
      freeLift: false,
    };
  }
  const allowance = freeLiftsPerYear(args.membership.portFee, args.rules);
  const free =
    (seasonType === "MAIN" || args.rules.freeLiftsInOffSeason) &&
    args.freeLiftsUsed < allowance;
  return {
    seasonType,
    customerType: "MEMBER",
    amountOre: free ? 0 : args.rules.residentExtraLiftOre,
    freeLift: free,
  };
}
