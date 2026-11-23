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

export type SeasonInput = {
  type: "MAIN" | "OFF";
  startDate: DateKey;
  endDate: DateKey; // inclusive
};

export type PriceInput = {
  seasonType: "MAIN" | "OFF";
  customerType: "MEMBER" | "NON_MEMBER";
  craneSize: "SMALL" | "BIG";
  amountOre: number;
};

/** Season covering the date; dates outside every season count as MAIN. */
export function seasonTypeFor(
  date: DateKey,
  seasons: SeasonInput[],
): "MAIN" | "OFF" {
  return (
    seasons.find((s) => s.startDate <= date && date <= s.endDate)?.type ??
    "MAIN"
  );
}

/** Member on that date: active membership, valid through the booking date. */
export function isMemberOn(
  date: DateKey,
  membership: {
    status: "ACTIVE" | "INACTIVE";
    validUntil: DateKey | null;
  } | null,
): boolean {
  return (
    !!membership &&
    membership.status === "ACTIVE" &&
    (membership.validUntil === null || date <= membership.validUntil)
  );
}

export function quote(args: {
  date: DateKey;
  craneSize: "SMALL" | "BIG";
  isMember: boolean;
  seasons: SeasonInput[];
  prices: PriceInput[];
}): {
  seasonType: "MAIN" | "OFF";
  customerType: "MEMBER" | "NON_MEMBER";
  amountOre: number;
} | null {
  const seasonType = seasonTypeFor(args.date, args.seasons);
  const customerType = args.isMember ? "MEMBER" : "NON_MEMBER";
  const price = args.prices.find(
    (p) =>
      p.seasonType === seasonType &&
      p.customerType === customerType &&
      p.craneSize === args.craneSize,
  );
  // No price configured → can't book (staff must set prices first).
  return price
    ? { seasonType, customerType, amountOre: price.amountOre }
    : null;
}
