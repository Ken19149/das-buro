// Which crane a boat uses. Shared by client (onboarding summary) and server
// (booking). Pure function so it's easy to test.

export type CraneSize = "SMALL" | "BIG";

export type CraneLimits = {
  id: string;
  name: string;
  size: CraneSize;
  maxBoatWeightKg: number;
  maxBoatLengthCm: number;
  isActive: boolean;
  sortOrder: number;
};

export type BoatDimensions = {
  weightKg: number;
  lengthCm: number;
  craneSizeOverride?: CraneSize | null;
};

const SIZE_ORDER: Record<CraneSize, number> = { SMALL: 0, BIG: 1 };

/**
 * Staff override wins (first active crane of that size). Otherwise the
 * smallest active crane whose limits fit the boat (limits are inclusive).
 * Returns null when no crane can lift the boat → customer must call the office.
 */
export function pickCrane<C extends CraneLimits>(
  boat: BoatDimensions,
  cranes: C[],
): C | null {
  const active = cranes
    .filter((c) => c.isActive)
    .sort(
      (a, b) =>
        SIZE_ORDER[a.size] - SIZE_ORDER[b.size] ||
        a.maxBoatWeightKg - b.maxBoatWeightKg ||
        a.sortOrder - b.sortOrder,
    );

  if (boat.craneSizeOverride) {
    return active.find((c) => c.size === boat.craneSizeOverride) ?? null;
  }

  return (
    active.find(
      (c) =>
        boat.weightKg <= c.maxBoatWeightKg &&
        boat.lengthCm <= c.maxBoatLengthCm,
    ) ?? null
  );
}

/**
 * Weight ranges offered in the boat form, for owners who don't know the exact
 * weight. We store the upper bound so crane selection is conservative.
 * The boundaries should line up with the crane limits (currently 3 t / 8 t).
 */
export const WEIGHT_RANGES = [
  { key: "upTo1", maxKg: 1000 },
  { key: "1to2", maxKg: 2000 },
  { key: "2to3", maxKg: 3000 },
  { key: "3to5", maxKg: 5000 },
  { key: "5to8", maxKg: 8000 },
  { key: "over8", maxKg: 8001 },
] as const;

export type WeightRangeKey = (typeof WEIGHT_RANGES)[number]["key"];
