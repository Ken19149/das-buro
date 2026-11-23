import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../client/components/ui/button";
import { bigInputClass, ChoiceButton, Field } from "../client/components/Field";
import {
  boatInputSchema,
  fieldErrors,
  withoutError,
  parseMetresToCm,
  type BoatInput,
} from "../onboarding/schemas";
import { WEIGHT_RANGES, type WeightRangeKey } from "../shared/cranes";

const BOAT_TYPES = ["SAILBOAT", "MOTORBOAT", "OTHER"] as const;

export function BoatForm({
  submitLabel,
  onSubmit,
}: {
  submitLabel: string;
  onSubmit: (boat: BoatInput) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [type, setType] = useState<BoatInput["type"]>("SAILBOAT");
  const [length, setLength] = useState("");
  const [weightRange, setWeightRange] = useState<WeightRangeKey | null>(null);
  const [knowsExactWeight, setKnowsExactWeight] = useState(false);
  const [exactWeight, setExactWeight] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const clear = (field: string) => setErrors((e) => withoutError(e, field));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const weightKg = knowsExactWeight
      ? Number(exactWeight.replace(/\D/g, "")) || NaN
      : WEIGHT_RANGES.find((r) => r.key === weightRange)?.maxKg ?? NaN;

    const parsed = boatInputSchema.safeParse({
      name,
      type,
      lengthCm: parseMetresToCm(length),
      weightKg,
      weightIsEstimate: !knowsExactWeight,
      registrationNumber: registrationNumber || undefined,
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
            {WEIGHT_RANGES.map((r) => (
              <ChoiceButton
                key={r.key}
                selected={weightRange === r.key}
                onClick={() => {
                  setWeightRange(r.key);
                  clear("weightKg");
                }}
              >
                {t(`boatForm.weightRanges.${r.key}`)}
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
