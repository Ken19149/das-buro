import { describe, expect, it } from "vitest";
import {
  needsWidth,
  pickCrane,
  weightOptionFor,
  weightOptions,
  type CraneLimits,
} from "./cranes";

// The marina's cranes per its website: yellow < 8 t and ≤ 3.75 m wide,
// red < 20 t and ≤ 4.65 m wide.
const yellow: CraneLimits = {
  id: "y",
  name: "Gul kran",
  maxBoatWeightKg: 8000,
  maxBoatWidthCm: 375,
  maxBoatLengthCm: null,
  isActive: true,
  sortOrder: 1,
};
const red: CraneLimits = {
  id: "r",
  name: "Rød kran",
  maxBoatWeightKg: 20000,
  maxBoatWidthCm: 465,
  maxBoatLengthCm: null,
  isActive: true,
  sortOrder: 2,
};
const cranes = [red, yellow]; // deliberately unsorted
const boat = (weightKg: number, widthCm: number | null) => ({
  weightKg,
  widthCm,
  lengthCm: 900,
});

describe("pickCrane", () => {
  it("picks the yellow crane for light, narrow boats", () => {
    expect(pickCrane(boat(3000, 300), cranes)?.id).toBe("y");
  });

  it("treats limits as inclusive", () => {
    expect(pickCrane(boat(8000, 375), cranes)?.id).toBe("y");
  });

  it("picks the red crane above the yellow weight limit", () => {
    expect(pickCrane(boat(8001, 300), cranes)?.id).toBe("r");
  });

  it("picks the red crane for a light boat that is too wide for yellow", () => {
    expect(pickCrane(boat(2000, 400), cranes)?.id).toBe("r");
  });

  it("returns null above 20 t", () => {
    expect(pickCrane(boat(20001, 300), cranes)).toBeNull();
  });

  it("returns null above 4.65 m wide", () => {
    expect(pickCrane(boat(5000, 466), cranes)).toBeNull();
  });

  it("respects a length limit when set", () => {
    const short = { ...yellow, maxBoatLengthCm: 800 };
    expect(pickCrane(boat(3000, 300), [short, red])?.id).toBe("r");
  });

  it("ignores inactive cranes", () => {
    const off = { ...yellow, isActive: false };
    expect(pickCrane(boat(1000, 250), [off, red])?.id).toBe("r");
  });

  it("prefers the crane with the lower weight limit", () => {
    expect(
      pickCrane(boat(1000, 250), [{ ...red, sortOrder: 0 }, yellow])?.id,
    ).toBe("y");
  });

  it("doesn't guess when the width is missing", () => {
    expect(pickCrane(boat(1000, null), cranes)).toBeNull();
    expect(needsWidth(boat(1000, null), cranes)).toBe(true);
    expect(needsWidth(boat(1000, 250), cranes)).toBe(false);
  });
});

describe("weightOptions", () => {
  it("sorts the limits and has no choice above the last one", () => {
    expect(weightOptions([6000, 3000])).toEqual([
      { maxKg: 3000, fromKg: 0 },
      { maxKg: 6000, fromKg: 3000 },
    ]);
  });

  it("ignores duplicates and nonsense", () => {
    expect(weightOptions([2000, 2000, 0, -5]).map((o) => o.maxKg)).toEqual([
      2000,
    ]);
  });

  it("finds the choice for boats saved with other weights", () => {
    const opts = weightOptions([3000, 6000, 8000]);
    expect(weightOptionFor(2500, opts)?.maxKg).toBe(3000);
    expect(weightOptionFor(6000, opts)?.maxKg).toBe(6000);
    expect(weightOptionFor(9000, opts)).toBeNull();
  });
});
