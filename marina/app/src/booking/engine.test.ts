import { describe, expect, it } from "vitest";
import {
  availability,
  capacitySlots,
  changeDeadline,
  compact,
  isMemberOn,
  nextOffset,
  quote,
  scheduledBlock,
  startMinutesFor,
  type PriceInput,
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
  const prices: PriceInput[] = [
    {
      seasonType: "MAIN",
      customerType: "MEMBER",
      craneSize: "SMALL",
      amountOre: 0,
    },
    {
      seasonType: "MAIN",
      customerType: "NON_MEMBER",
      craneSize: "SMALL",
      amountOre: 60000,
    },
    {
      seasonType: "OFF",
      customerType: "MEMBER",
      craneSize: "SMALL",
      amountOre: 40000,
    },
  ];
  const seasons = [
    { type: "OFF" as const, startDate: "2026-11-01", endDate: "2027-03-31" },
  ];

  it("members are free in main season, pay in off-season", () => {
    expect(
      quote({
        date: "2027-05-01",
        craneSize: "SMALL",
        isMember: true,
        seasons,
        prices,
      })?.amountOre,
    ).toBe(0);
    expect(
      quote({
        date: "2027-01-10",
        craneSize: "SMALL",
        isMember: true,
        seasons,
        prices,
      })?.amountOre,
    ).toBe(40000);
  });

  it("non-members pay; missing price → null", () => {
    expect(
      quote({
        date: "2027-05-01",
        craneSize: "SMALL",
        isMember: false,
        seasons,
        prices,
      })?.amountOre,
    ).toBe(60000);
    expect(
      quote({
        date: "2027-05-01",
        craneSize: "BIG",
        isMember: false,
        seasons,
        prices,
      }),
    ).toBeNull();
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
});
