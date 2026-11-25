// Which crane a boat uses. Shared by client (onboarding summary) and server
// (booking). Pure function so it's easy to test.

export type CraneSize = "SMALL" | "BIG";

export type CraneLimits = {
  id: string;
  name: string;
  size: CraneSize;
  maxBoatWeightKg: number;
  maxBoatWidthCm: number | null; // null = no limit
  maxBoatLengthCm: number | null; // null = no limit
  isActive: boolean;
  sortOrder: number;
};

export type BoatDimensions = {
  weightKg: number;
  lengthCm: number;
  widthCm: number | null; // null = not given yet (older boats)
  craneSizeOverride?: CraneSize | null;
};

const SIZE_ORDER: Record<CraneSize, number> = { SMALL: 0, BIG: 1 };

function sortedActive<C extends CraneLimits>(cranes: C[]): C[] {
  return cranes
    .filter((c) => c.isActive)
    .sort(
      (a, b) =>
        SIZE_ORDER[a.size] - SIZE_ORDER[b.size] ||
        a.maxBoatWeightKg - b.maxBoatWeightKg ||
        a.sortOrder - b.sortOrder,
    );
}

/**
 * Staff override wins (first active crane of that size). Otherwise the
 * smallest active crane whose limits fit the boat (limits are inclusive).
 * Returns null when no crane can lift the boat → external crane company.
 * A boat without a width only fits cranes without a width limit; callers
 * should ask for the width first (see `needsWidth`).
 */
export function pickCrane<C extends CraneLimits>(
  boat: BoatDimensions,
  cranes: C[],
): C | null {
  const active = sortedActive(cranes);
  if (boat.craneSizeOverride) {
    return active.find((c) => c.size === boat.craneSizeOverride) ?? null;
  }
  return (
    active.find(
      (c) =>
        boat.weightKg <= c.maxBoatWeightKg &&
        (c.maxBoatLengthCm === null || boat.lengthCm <= c.maxBoatLengthCm) &&
        (c.maxBoatWidthCm === null ||
          (boat.widthCm !== null && boat.widthCm <= c.maxBoatWidthCm)),
    ) ?? null
  );
}

/** The boat's width is missing and at least one crane limits width. */
export function needsWidth(
  boat: BoatDimensions,
  cranes: CraneLimits[],
): boolean {
  return (
    boat.widthCm === null &&
    !boat.craneSizeOverride &&
    cranes.some((c) => c.isActive && c.maxBoatWidthCm !== null)
  );
}

/**
 * Weight ranges offered in the boat form, for owners who don't know the exact
 * weight. We store the upper bound so crane selection is conservative.
 * The boundaries line up with the crane limits (yellow 8 t, red 20 t).
 */
export const WEIGHT_RANGES = [
  { key: "upTo2", maxKg: 2000 },
  { key: "2to5", maxKg: 5000 },
  { key: "5to8", maxKg: 8000 },
  { key: "8to12", maxKg: 12000 },
  { key: "12to20", maxKg: 20000 },
  { key: "over20", maxKg: 20001 },
] as const;

export type WeightRangeKey = (typeof WEIGHT_RANGES)[number]["key"];
