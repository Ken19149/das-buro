import type { TFunction } from "i18next";
import { formatTonnes, type WeightOption } from "../shared/cranes";

type BoatLike = {
  type: string;
  typeOther: string | null;
  cradle: "STANDARD" | "PRIVATE" | null;
  landPlotNumber: string | null;
};

/** "Sejlbåd", or the owner's own words for "Andet" (e.g. "Katamaran"). */
export function boatTypeText(b: BoatLike, t: TFunction): string {
  return b.type === "OTHER" && b.typeOther
    ? b.typeOther
    : t(`boatForm.types.${b.type}`);
}

/** "Havnens bukkesæt" / "Eget bukkesæt, landplads 12" / null if not given. */
export function cradleText(b: BoatLike, t: TFunction): string | null {
  if (!b.cradle) return null;
  const base = t(`boatForm.cradleShort.${b.cradle}`);
  return b.cradle === "PRIVATE" && b.landPlotNumber
    ? `${base}, ${t("boatForm.landPlotShort", { n: b.landPlotNumber })}`
    : base;
}

/** "3–6 ton" */
export function weightOptionLabel(
  o: WeightOption,
  t: TFunction,
  lang: string,
): string {
  return t("boatForm.weightBetween", {
    from: formatTonnes(o.fromKg, lang),
    to: formatTonnes(o.maxKg, lang),
  });
}

/**
 * The boat's weight as the owner chose it ("3–6 ton"). Boats saved with other
 * weight choices or an exact weight show what was saved ("≤ 5 t", "7 t").
 */
export function weightText(
  b: { weightKg: number; weightIsEstimate: boolean },
  options: WeightOption[],
  t: TFunction,
  lang: string,
): string {
  const option = options.find((o) => o.maxKg === b.weightKg);
  if (b.weightIsEstimate && option) return weightOptionLabel(option, t, lang);
  return `${b.weightIsEstimate ? "≤ " : ""}${formatTonnes(b.weightKg, lang)} t`;
}
