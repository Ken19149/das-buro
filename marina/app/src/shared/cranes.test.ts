import { describe, expect, it } from "vitest";
import { pickCrane, type CraneLimits } from "./cranes";

const small: CraneLimits = {
  id: "s",
  name: "Lille kran",
  size: "SMALL",
  maxBoatWeightKg: 3000,
  maxBoatLengthCm: 2000,
  isActive: true,
  sortOrder: 1,
};
const big: CraneLimits = {
  id: "b",
  name: "Stor kran",
  size: "BIG",
  maxBoatWeightKg: 8000,
  maxBoatLengthCm: 2000,
  isActive: true,
  sortOrder: 2,
};
const cranes = [big, small]; // deliberately unsorted

describe("pickCrane", () => {
  it("picks the small crane for light boats", () => {
    expect(pickCrane({ weightKg: 1500, lengthCm: 700 }, cranes)?.id).toBe("s");
  });

  it("treats the limit as inclusive", () => {
    expect(pickCrane({ weightKg: 3000, lengthCm: 700 }, cranes)?.id).toBe("s");
  });

  it("picks the big crane above the small limit", () => {
    expect(pickCrane({ weightKg: 3001, lengthCm: 700 }, cranes)?.id).toBe("b");
  });

  it("returns null when no crane can lift the boat", () => {
    expect(pickCrane({ weightKg: 8001, lengthCm: 700 }, cranes)).toBeNull();
  });

  it("respects length limits too", () => {
    const shortSmall = { ...small, maxBoatLengthCm: 800 };
    expect(
      pickCrane({ weightKg: 1000, lengthCm: 900 }, [shortSmall, big])?.id,
    ).toBe("b");
  });

  it("uses the staff override even if a smaller crane fits", () => {
    expect(
      pickCrane(
        { weightKg: 1000, lengthCm: 700, craneSizeOverride: "BIG" },
        cranes,
      )?.id,
    ).toBe("b");
  });

  it("ignores inactive cranes", () => {
    const offline = { ...small, isActive: false };
    expect(
      pickCrane({ weightKg: 1000, lengthCm: 700 }, [offline, big])?.id,
    ).toBe("b");
  });
});
