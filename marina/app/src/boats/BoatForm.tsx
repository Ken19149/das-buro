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
import { formatTonnes, weightOptionFor, weightOptions } from "../shared/cranes";
import { weightOptionLabel } from "./boatText";

const BOAT_TYPES = ["SAILBOAT", "MOTORBOAT", "OTHER"] as const;
const CRADLES = ["STANDARD", "PRIVATE"] as const;

/** A saved boat as the form gets it (older boats may lack some answers). */
export type BoatFormInitial = Omit<
  BoatInput,
  | "model"
  | "widthCm"
  | "cradle"
  | "typeOther"
  | "landPlotNumber"
  | "registrationNumber"
> & {
  model: string | null;
  widthCm: number | null;
  cradle: BoatInput["cradle"] | null;
  typeOther: string | null;
  landPlotNumber: string | null;
  registrationNumber?: string | null;
};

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
  // The office sets the weight choices (Kraner page).
  const { data: priceInfo } = useQuery(getPriceInfo);
  const ranges = weightOptions(priceInfo?.weightOptionsKg ?? []);
  // The choice the saved weight falls in (boats from before may have another).
  const savedRange = initial
    ? weightOptionFor(initial.weightKg, ranges)?.maxKg ?? null
    : null;
  const [name, setName] = useState(initial?.name ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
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
  // Upper limit in kg of the chosen weight choice; null = not touched.
  const [pickedRange, setPickedRange] = useState<number | null>(null);
  const weightRange = pickedRange ?? savedRange;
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
    // Same choice as before: keep the saved weight, so editing something else
    // never moves the boat to another crane.
    const keepWeight = initial && weightRange === savedRange;

    const parsed = boatInputSchema.safeParse({
      name,
      model,
      type,
      lengthCm: parseMetresToCm(length),
      widthCm: parseMetresToCm(width),
      weightKg:
        weightRange === null
          ? NaN
          : keepWeight
            ? initial.weightKg
            : weightRange,
      weightIsEstimate: keepWeight ? initial.weightIsEstimate : true,
      registrationNumber: registrationNumber || undefined,
      typeOther: type === "OTHER" ? typeOther || undefined : undefined,
      cradle: cradle ?? undefined,
      landPlotNumber:
        cradle === "PRIVATE" ? landPlotNumber || undefined : undefined,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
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

      <Field
        id="boat-model"
        label={t("boatForm.model")}
        hint={t("boatForm.modelHint")}
        error={errors.model}
      >
        <input
          id="boat-model"
          className={bigInputClass}
          value={model}
          onChange={(e) => {
            setModel(e.target.value);
            clear("model");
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
        hint={t("boatForm.weightHint")}
        error={errors.weightKg}
      >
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
                setPickedRange(r.maxKg);
                clear("weightKg");
              }}
            >
              {weightOptionLabel(r, t, i18n.language)}
            </ChoiceButton>
          ))}
        </div>
        {ranges.length > 0 && (
          <p className="text-muted-foreground text-base">
            {t("boatForm.weightTooHeavy", {
              t: formatTonnes(ranges[ranges.length - 1].maxKg, i18n.language),
            })}
          </p>
        )}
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
