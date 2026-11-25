import type { TFunction } from "i18next";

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
