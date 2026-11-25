import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getPriceInfo, useQuery } from "wasp/client/operations";
import { Button } from "../client/components/ui/button";
import { bigInputClass, ChoiceButton, Field } from "../client/components/Field";
import {
  boatInputSchema,
  fieldErrors,
  withoutError,
  parseMetresToCm,
  type BoatInput,
} from "../onboarding/schemas";
import {
  formatTonnes,
  weightOptions,
  type WeightOption,
} from "../shared/cranes";

const BOAT_TYPES = ["SAILBOAT", "MOTORBOAT", "OTHER"] as const;
const CRADLES = ["STANDARD", "PRIVATE"] as const;

/** A saved boat as the form gets it (older boats may lack width/cradle). */
export type BoatFormInitial = Omit<
  BoatInput,
  "widthCm" | "cradle" | "typeOther" | "landPlotNumber" | "registrationNumber"
> & {
  widthCm: number | null;
  cradle: BoatInput["cradle"] | null;
  typeOther: string | null;
  landPlotNumber: string | null;
  registrationNumber?: string | null;
};

export function weightOptionLabel(o: WeightOption, t: TFunction, lang: string) {
  if (o.over)
    return t("boatForm.weightOver", { t: formatTonnes(o.fromKg, lang) });
  if (o.fromKg === 0)
    return t("boatForm.weightUnder", { t: formatTonnes(o.maxKg, lang) });
  return t("boatForm.weightBetween", {
    from: formatTonnes(o.fromKg, lang),
    to: formatTonnes(o.maxKg, lang),
  });
}

export function BoatForm({
  submitLabel,
  onSubmit,
  initial,
}: {
  submitLabel: string;
  onSubmit: (boat: BoatInput) => Promise<void>;
  /** Existing boat when editing (older boats may lack a width). */
  initial?: BoatFormInitial;
}) {
  const { t, i18n } = useTranslation();
  // The office sets the weight choices (Kraner page); the defaults until loaded.
  const { data: priceInfo } = useQuery(getPriceInfo);
  const ranges = weightOptions(
    priceInfo?.weightOptionsKg ?? [2000, 5000, 8000, 12000, 20000],
  );
  const initialRange = initial?.weightIsEstimate ? initial.weightKg : null;
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<BoatInput["type"]>(
    initial?.type ?? "SAILBOAT",
  );
  const [length, setLength] = useState(
    initial
      ? (initial.lengthCm / 100).toLocaleString(
          i18n.language === "da" ? "da-DK" : "en-GB",
        )
      : "",
  );
  const [width, setWidth] = useState(
    initial?.widthCm
      ? (initial.widthCm / 100).toLocaleString(
          i18n.language === "da" ? "da-DK" : "en-GB",
        )
      : "",
  );
  // Upper limit in kg of the chosen weight choice.
  const [weightRange, setWeightRange] = useState<number | null>(initialRange);
  const [knowsExactWeight, setKnowsExactWeight] = useState(
    !!initial && !initialRange,
  );
  const [exactWeight, setExactWeight] = useState(
    initial && !initialRange ? String(initial.weightKg) : "",
  );
  const [typeOther, setTypeOther] = useState(initial?.typeOther ?? "");
  const [cradle, setCradle] = useState<BoatInput["cradle"] | null>(
    initial?.cradle ?? null,
  );
  const [landPlotNumber, setLandPlotNumber] = useState(
    initial?.landPlotNumber ?? "",
  );
  const [registrationNumber, setRegistrationNumber] = useState(
    initial?.registrationNumber ?? "",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const clear = (field: string) => setErrors((e) => withoutError(e, field));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const weightKg = knowsExactWeight
      ? Number(exactWeight.replace(/\D/g, "")) || NaN
      : ranges.find((r) => r.maxKg === weightRange)?.maxKg ?? NaN;

    const parsed = boatInputSchema.safeParse({
      name,
      type,
      lengthCm: parseMetresToCm(length),
      widthCm: parseMetresToCm(width),
      weightKg,
      weightIsEstimate: !knowsExactWeight,
      registrationNumber: registrationNumber || undefined,
      typeOther: type === "OTHER" ? typeOther || undefined : undefined,
      cradle: cradle ?? undefined,
      landPlotNumber:
        cradle === "PRIVATE" ? landPlotNumber || undefined : undefined,
    });
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      // NaN weight from an unpicked range should read "choose a weight"
      if (errs.weightKg && !knowsExactWeight)
        errs.weightKg = "boatForm.errors.weightRequired";
      setErrors(errs);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8" noValidate>
      <Field id="boat-name" label={t("boatForm.name")} error={errors.name}>
        <input
          id="boat-name"
          className={bigInputClass}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clear("name");
          }}
          autoComplete="off"
        />
      </Field>

      <Field id="boat-type" label={t("boatForm.type")}>
        <div
          role="radiogroup"
          id="boat-type"
          className="grid gap-3 sm:grid-cols-3"
        >
          {BOAT_TYPES.map((bt) => (
            <ChoiceButton
              key={bt}
              selected={type === bt}
              onClick={() => setType(bt)}
            >
              {t(`boatForm.types.${bt}`)}
            </ChoiceButton>
          ))}
        </div>
      </Field>

      {type === "OTHER" && (
        <Field
          id="boat-type-other"
          label={t("boatForm.typeOther")}
          hint={t("boatForm.typeOtherHint")}
          optional
          error={errors.typeOther}
        >
          <input
            id="boat-type-other"
            className={bigInputClass}
            value={typeOther}
            onChange={(e) => {
              setTypeOther(e.target.value);
              clear("typeOther");
            }}
            autoComplete="off"
          />
        </Field>
      )}

      <Field
        id="boat-length"
        label={t("boatForm.length")}
        hint={t("boatForm.lengthHint")}
        error={errors.lengthCm}
      >
        <input
          id="boat-length"
          className={bigInputClass}
          inputMode="decimal"
          value={length}
          onChange={(e) => {
            setLength(e.target.value);
            clear("lengthCm");
          }}
        />
      </Field>

      <Field
        id="boat-width"
        label={t("boatForm.width")}
        hint={t("boatForm.widthHint")}
        error={errors.widthCm}
      >
        <input
          id="boat-width"
          className={bigInputClass}
          inputMode="decimal"
          value={width}
          onChange={(e) => {
            setWidth(e.target.value);
            clear("widthCm");
          }}
        />
      </Field>

      <Field
        id="boat-weight"
        label={t("boatForm.weight")}
        hint={knowsExactWeight ? undefined : t("boatForm.weightHint")}
        error={errors.weightKg}
      >
        {knowsExactWeight ? (
          <input
            id="boat-weight"
            aria-label={t("boatForm.exactWeight")}
            placeholder={t("boatForm.exactWeight")}
            className={bigInputClass}
            inputMode="numeric"
            value={exactWeight}
            onChange={(e) => {
              setExactWeight(e.target.value);
              clear("weightKg");
            }}
          />
        ) : (
          <div
            role="radiogroup"
            id="boat-weight"
            className="grid gap-3 sm:grid-cols-2"
          >
            {ranges.map((r) => (
              <ChoiceButton
                key={r.maxKg}
                selected={weightRange === r.maxKg}
                onClick={() => {
                  setWeightRange(r.maxKg);
                  clear("weightKg");
                }}
              >
                {weightOptionLabel(r, t, i18n.language)}
              </ChoiceButton>
            ))}
          </div>
        )}
        <label className="mt-1 flex min-h-12 cursor-pointer items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={knowsExactWeight}
            onChange={(e) => {
              setKnowsExactWeight(e.target.checked);
              clear("weightKg");
            }}
          />
          {t("boatForm.exactWeightToggle")}
        </label>
      </Field>

      <Field
        id="boat-cradle"
        label={t("boatForm.cradle")}
        hint={t("boatForm.cradleHint")}
        error={errors.cradle}
      >
        <div
          role="radiogroup"
          id="boat-cradle"
          className="grid gap-3 sm:grid-cols-2"
        >
          {CRADLES.map((c) => (
            <ChoiceButton
              key={c}
              selected={cradle === c}
              onClick={() => {
                setCradle(c);
                clear("cradle");
              }}
            >
              {t(`boatForm.cradles.${c}`)}
            </ChoiceButton>
          ))}
        </div>
      </Field>

      {cradle === "PRIVATE" && (
        <Field
          id="boat-landplot"
          label={t("boatForm.landPlotNumber")}
          hint={t("boatForm.landPlotNumberHint")}
          optional
          error={errors.landPlotNumber}
        >
          <input
            id="boat-landplot"
            className={bigInputClass}
            value={landPlotNumber}
            onChange={(e) => {
              setLandPlotNumber(e.target.value);
              clear("landPlotNumber");
            }}
            autoComplete="off"
          />
        </Field>
      )}

      <Field
        id="boat-reg"
        label={t("boatForm.registrationNumber")}
        optional
        error={errors.registrationNumber}
      >
        <input
          id="boat-reg"
          className={bigInputClass}
          value={registrationNumber}
          onChange={(e) => {
            setRegistrationNumber(e.target.value);
            clear("registrationNumber");
          }}
          autoComplete="off"
        />
      </Field>

      <Button
        type="submit"
        size="lg"
        className="h-14 text-lg"
        disabled={submitting}
      >
        {submitLabel}
      </Button>
    </form>
  );
}
