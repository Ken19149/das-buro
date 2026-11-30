import { describe, expect, it } from "vitest";
import {
  availability,
  capacitySlots,
  changeDeadline,
  compact,
  feeDueDate,
  isMemberOn,
  unpaidFeeYear,
  nextOffset,
  quote,
  scheduledBlock,
  startMinutesFor,
  seasonTypeFor,
  type PricingRules,
  type TemplateInput,
} from "./engine";
import {
  addDays,
  formatMinutes,
  isoWeekday,
  localToUtc,
  todayKey,
} from "./time";

const TZ = "Europe/Copenhagen";

const template = (over: Partial<TemplateInput> = {}): TemplateInput => ({
  craneId: "small",
  weekday: 1,
  period: "MORNING",
  startMinutes: 480,
  endMinutes: 720,
  slotMinutes: 30,
  validFrom: null,
  validUntil: null,
  isActive: true,
  ...over,
});

describe("time helpers", () => {
  it("knows ISO weekdays", () => {
    expect(isoWeekday("2027-04-12")).toBe(1); // Monday
    expect(isoWeekday("2027-04-18")).toBe(7); // Sunday
  });

  it("adds days across month ends", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
  });

  it("converts local time to UTC in winter (UTC+1) and summer (UTC+2)", () => {
    expect(localToUtc("2027-01-15", 480, TZ).toISOString()).toBe(
      "2027-01-15T07:00:00.000Z",
    );
    expect(localToUtc("2027-06-15", 480, TZ).toISOString()).toBe(
      "2027-06-15T06:00:00.000Z",
    );
  });

  it("handles the DST switch days", () => {
    // Clocks go forward 02:00→03:00 on 2027-03-28 and back on 2027-10-31.
    expect(localToUtc("2027-03-28", 480, TZ).toISOString()).toBe(
      "2027-03-28T06:00:00.000Z",
    );
    expect(localToUtc("2027-10-31", 480, TZ).toISOString()).toBe(
      "2027-10-31T07:00:00.000Z",
    );
  });

  it("gives today's date in the marina time zone", () => {
    // 23:30 UTC on Jan 1 is already Jan 2 in Copenhagen
    expect(todayKey(new Date("2027-01-01T23:30:00Z"), TZ)).toBe("2027-01-02");
  });

  it("formats minutes", () => {
    expect(formatMinutes(570)).toBe("09:30");
  });
});

describe("schedule", () => {
  it("finds the block for a weekday", () => {
    const b = scheduledBlock(
      "2027-04-12",
      "MORNING",
      "small",
      [template()],
      [],
    );
    expect(b).toMatchObject({ startMinutes: 480, endMinutes: 720 });
    expect(capacitySlots(b!)).toBe(8);
  });

  it("returns null on other weekdays, inactive or out-of-range templates", () => {
    expect(
      scheduledBlock("2027-04-13", "MORNING", "small", [template()], []),
    ).toBeNull();
    expect(
      scheduledBlock(
        "2027-04-12",
        "MORNING",
        "small",
        [template({ isActive: false })],
        [],
      ),
    ).toBeNull();
    expect(
      scheduledBlock(
        "2027-04-12",
        "MORNING",
        "small",
        [template({ validUntil: "2027-03-31" })],
        [],
      ),
    ).toBeNull();
  });

  it("respects closures for all cranes, one crane, or one period", () => {
    const t = [template()];
    expect(
      scheduledBlock("2027-04-12", "MORNING", "small", t, [
        { date: "2027-04-12", craneId: null, period: null },
      ]),
    ).toBeNull();
    expect(
      scheduledBlock("2027-04-12", "MORNING", "small", t, [
        { date: "2027-04-12", craneId: "big", period: null },
      ]),
    ).not.toBeNull();
    expect(
      scheduledBlock("2027-04-12", "MORNING", "small", t, [
        { date: "2027-04-12", craneId: null, period: "AFTERNOON" },
      ]),
    ).not.toBeNull();
  });
});

describe("queue", () => {
  it("appends at the end", () => {
    expect(nextOffset([])).toBe(0);
    expect(
      nextOffset([
        { id: "a", slotOffset: 0, slotCount: 1 },
        { id: "b", slotOffset: 1, slotCount: 2 },
      ]),
    ).toBe(3);
  });

  it("compacts gaps but keeps the order", () => {
    // a@0, (cancelled @1), c@2, d@3 (2 slots) → c moves to 1, d to 2
    const moves = compact([
      { id: "d", slotOffset: 3, slotCount: 2 },
      { id: "a", slotOffset: 0, slotCount: 1 },
      { id: "c", slotOffset: 2, slotCount: 1 },
    ]);
    expect(moves).toEqual([
      { id: "c", from: 2, to: 1 },
      { id: "d", from: 3, to: 2 },
    ]);
  });

  it("computes start times", () => {
    expect(
      formatMinutes(startMinutesFor({ startMinutes: 480, slotMinutes: 30 }, 3)),
    ).toBe("09:30");
  });
});

describe("deadline and availability", () => {
  const block = {
    date: "2027-06-15",
    period: "MORNING" as const,
    craneId: "small",
    startMinutes: 480,
    endMinutes: 720,
    slotMinutes: 30,
  };

  it("puts the deadline 72h before the block starts", () => {
    expect(changeDeadline(block, 72, TZ).toISOString()).toBe(
      "2027-06-12T06:00:00.000Z",
    );
  });

  const base = {
    block,
    live: [],
    slotsPerBooking: 1,
    timeZone: TZ,
    horizonEnd: "2027-12-31",
    now: new Date("2027-06-01T00:00:00Z"),
  };

  it("is available with room, few-left near the end, full when full", () => {
    expect(availability(base)).toEqual({
      status: "AVAILABLE",
      bookingsLeft: 8,
    });
    const six = Array.from({ length: 6 }, (_, i) => ({
      id: String(i),
      slotOffset: i,
      slotCount: 1,
    }));
    expect(availability({ ...base, live: six }).status).toBe("FEW_LEFT");
    const eight = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      slotOffset: i,
      slotCount: 1,
    }));
    expect(availability({ ...base, live: eight }).status).toBe("FULL");
  });

  it("counts bookings, not slots, when a booking takes 2 slots", () => {
    expect(availability({ ...base, slotsPerBooking: 2 }).bookingsLeft).toBe(4);
  });

  it("is closed without a schedule, past once started or beyond the horizon", () => {
    expect(availability({ ...base, block: null }).status).toBe("CLOSED");
    expect(availability({ ...base, blockStatus: "CLOSED" }).status).toBe(
      "CLOSED",
    );
    expect(
      availability({ ...base, now: new Date("2027-06-15T06:00:00Z") }).status,
    ).toBe("PAST");
    expect(availability({ ...base, horizonEnd: "2027-06-14" }).status).toBe(
      "PAST",
    );
  });
});

describe("pricing", () => {
  // Tariff 2026: residents get 2 (full port fee) or 1 (half) free lifts a
  // year, extra lifts 600 kr; non-residents pay the crane's price.
  const rules: PricingRules = {
    residentExtraLiftOre: 60000,
    freeLiftsFullPortFee: 2,
    freeLiftsHalfPortFee: 1,
    freeLiftsInOffSeason: false,
    seasons: [
      { startMonth: 4, startDay: 1, endMonth: 5, endDay: 31 },
      { startMonth: 10, startDay: 1, endMonth: 11, endDay: 30 },
    ],
  };
  const yellow = { nonResidentPriceOre: 200000 };
  const full = {
    status: "ACTIVE" as const,
    validUntil: null,
    portFee: "FULL" as const,
  };
  const half = { ...full, portFee: "HALF" as const };

  it("knows the lifting seasons, including ones wrapping the new year", () => {
    expect(seasonTypeFor("2027-04-01", rules.seasons)).toBe("MAIN");
    expect(seasonTypeFor("2027-05-31", rules.seasons)).toBe("MAIN");
    expect(seasonTypeFor("2027-06-01", rules.seasons)).toBe("OFF");
    expect(seasonTypeFor("2027-11-30", rules.seasons)).toBe("MAIN");
    const winter = [{ startMonth: 11, startDay: 15, endMonth: 2, endDay: 10 }];
    expect(seasonTypeFor("2027-01-05", winter)).toBe("MAIN");
    expect(seasonTypeFor("2027-03-01", winter)).toBe("OFF");
  });

  it("full port fee: two free lifts a year, then the extra-lift price", () => {
    const q = (used: number) =>
      quote({
        date: "2027-04-10",
        crane: yellow,
        membership: full,
        freeLiftsUsed: used,
        rules,
      });
    expect(q(0)).toMatchObject({
      amountOre: 0,
      freeLift: true,
      customerType: "MEMBER",
    });
    expect(q(1)).toMatchObject({ amountOre: 0, freeLift: true });
    expect(q(2)).toMatchObject({ amountOre: 60000, freeLift: false });
  });

  it("half port fee: one free lift", () => {
    const q = (used: number) =>
      quote({
        date: "2027-04-10",
        crane: yellow,
        membership: half,
        freeLiftsUsed: used,
        rules,
      });
    expect(q(0).amountOre).toBe(0);
    expect(q(1).amountOre).toBe(60000);
  });

  it("residents pay outside the lifting seasons unless allowed", () => {
    const args = {
      date: "2027-07-10",
      crane: yellow,
      membership: full,
      freeLiftsUsed: 0,
    };
    expect(quote({ ...args, rules }).amountOre).toBe(60000);
    expect(
      quote({ ...args, rules: { ...rules, freeLiftsInOffSeason: true } })
        .amountOre,
    ).toBe(0);
  });

  it("non-residents pay the crane's price in every season", () => {
    for (const date of ["2027-04-10", "2027-07-10"]) {
      expect(
        quote({
          date,
          crane: yellow,
          membership: null,
          freeLiftsUsed: 0,
          rules,
        }),
      ).toMatchObject({
        amountOre: 200000,
        customerType: "NON_MEMBER",
        freeLift: false,
      });
    }
  });

  it("an expired membership prices as non-resident", () => {
    expect(
      quote({
        date: "2027-04-10",
        crane: yellow,
        membership: { ...full, validUntil: "2027-03-31" },
        freeLiftsUsed: 0,
        rules,
      }).amountOre,
    ).toBe(200000);
  });

  it("membership must be active and valid on the booking date", () => {
    expect(
      isMemberOn("2027-05-01", { status: "ACTIVE", validUntil: null }),
    ).toBe(true);
    expect(
      isMemberOn("2027-05-01", { status: "ACTIVE", validUntil: "2027-04-30" }),
    ).toBe(false);
    expect(
      isMemberOn("2027-05-01", { status: "INACTIVE", validUntil: null }),
    ).toBe(false);
    expect(isMemberOn("2027-05-01", null)).toBe(false);
  });

  it("stops counting an unpaid membership after the yearly due date", () => {
    const rule = (today: string) => ({ dueMonth: 3, dueDay: 1, today });
    const m = (paidYear: number | null, today: string) => ({
      status: "ACTIVE" as const,
      validUntil: null,
      paidYear,
      feeRule: rule(today),
    });
    // paid for the year
    expect(isMemberOn("2027-05-01", m(2027, "2027-04-01"))).toBe(true);
    // not paid, but the due date hasn't come yet: still member prices
    expect(isMemberOn("2027-05-01", m(2026, "2027-02-28"))).toBe(true);
    expect(isMemberOn("2027-05-01", m(2026, "2026-12-01"))).toBe(true);
    // not paid and past the due date
    expect(isMemberOn("2027-05-01", m(2026, "2027-03-01"))).toBe(false);
    expect(isMemberOn("2027-05-01", m(null, "2027-03-02"))).toBe(false);
    expect(unpaidFeeYear("2027-05-01", m(2026, "2027-03-01"))).toBe(2027);
    // no check configured
    expect(
      isMemberOn("2027-05-01", { ...m(null, "2027-06-01"), feeRule: null }),
    ).toBe(true);
    expect(feeDueDate(2027, { dueMonth: 2, dueDay: 29 })).toBe("2027-02-28");
  });
});
