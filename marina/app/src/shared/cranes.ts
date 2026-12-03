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
 * Weight choices in the boat form. The office sets the upper limits
 * (Settings.weightOptionsKg, matching the cradles and the cranes); there is no
 * choice above the last one, because no crane can lift it. We store the upper
 * limit, so crane selection is conservative.
 */
export type WeightOption = {
  /** Stored as the boat's weight. */
  maxKg: number;
  /** Lower bound in kg (0 for the first), for the label. */
  fromKg: number;
};

export function weightOptions(limitsKg: number[]): WeightOption[] {
  const limits = [...new Set(limitsKg)]
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b);
  return limits.map((maxKg, i) => ({
    maxKg,
    fromKg: i === 0 ? 0 : limits[i - 1],
  }));
}

/** The choice a weight falls in, or null if it is above the last one. */
export function weightOptionFor(
  weightKg: number,
  options: WeightOption[],
): WeightOption | null {
  return options.find((o) => weightKg <= o.maxKg) ?? null;
}

/** "2", "2,5" (da) or "2.5" (en) tonnes, from kg. */
export function formatTonnes(kg: number, lang: string): string {
  return (kg / 1000).toLocaleString(lang === "en" ? "en-GB" : "da-DK", {
    maximumFractionDigits: 2,
  });
}
