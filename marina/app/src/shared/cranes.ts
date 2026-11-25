// Which crane a boat uses. Shared by client (onboarding summary) and server
// (booking). Pure function so it's easy to test.

export type CraneLimits = {
  id: string;
  name: string;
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
};

function sortedActive<C extends CraneLimits>(cranes: C[]): C[] {
  return cranes
    .filter((c) => c.isActive)
    .sort(
      (a, b) =>
        a.maxBoatWeightKg - b.maxBoatWeightKg || a.sortOrder - b.sortOrder,
    );
}

/**
 * The smallest active crane whose limits fit the boat (limits are inclusive).
 * Returns null when no crane can lift the boat → external crane company.
 * A boat without a width only fits cranes without a width limit; callers
 * should ask for the width first (see `needsWidth`).
 */
export function pickCrane<C extends CraneLimits>(
  boat: BoatDimensions,
  cranes: C[],
): C | null {
  return (
    sortedActive(cranes).find(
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
    cranes.some((c) => c.isActive && c.maxBoatWidthCm !== null)
  );
}

/**
 * Weight choices in the boat form, for owners who don't know the exact
 * weight. The office sets the upper limits (Settings.weightOptionsKg, e.g.
 * to match the cradles or the crane limits); a last "over N t" choice is
 * added. We store the upper limit, so crane selection is conservative.
 */
export type WeightOption = {
  /** Stored as the boat's weight. */
  maxKg: number;
  /** Lower bound in kg (0 for the first), for the label. */
  fromKg: number;
  /** The open-ended last choice ("over N t"). */
  over: boolean;
};

export function weightOptions(limitsKg: number[]): WeightOption[] {
  const limits = [...new Set(limitsKg)]
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b);
  const options = limits.map((maxKg, i) => ({
    maxKg,
    fromKg: i === 0 ? 0 : limits[i - 1],
    over: false,
  }));
  const last = limits[limits.length - 1];
  if (last !== undefined)
    options.push({ maxKg: last + 1, fromKg: last, over: true });
  return options;
}

/** "2", "2,5" (da) or "2.5" (en) tonnes, from kg. */
export function formatTonnes(kg: number, lang: string): string {
  return (kg / 1000).toLocaleString(lang === "en" ? "en-GB" : "da-DK", {
    maximumFractionDigits: 2,
  });
}
