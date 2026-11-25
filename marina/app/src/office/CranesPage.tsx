import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import { getCranes, saveCrane, useQuery } from "wasp/client/operations";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { parseMetresToCm } from "../onboarding/schemas";
import { bigInputClass, ChoiceButton, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { cn } from "../client/utils";
import { formatKroner } from "../booking/format";
import type { CraneRow } from "./admin";

/** /admin/cranes — admins add and edit cranes (limits decide which crane a boat gets). */
export function CranesPage({ user }: { user: AuthUser }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "da" ? "da-DK" : "en-GB";
  const { data: cranes, isLoading } = useQuery(getCranes);
  const [editing, setEditing] = useState<string | "new" | null>(null);

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.cranes.title")} />
      <p className="text-muted-foreground mb-6 max-w-3xl text-lg">
        {t("office.cranes.intro")}
      </p>
      {isLoading && <p className="text-lg">{t("common.loading")}</p>}

      <ul className="flex max-w-3xl flex-col gap-4">
        {cranes?.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <CraneForm
                crane={c}
                cranes={cranes}
                onDone={() => setEditing(null)}
              />
            </li>
          ) : (
            <li
              key={c.id}
              className={cn(
                "border-border bg-card rounded-lg border p-4 sm:p-5",
                !c.isActive && "opacity-70",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">
                    {c.name}
                    <span className="text-muted-foreground ml-2 text-base font-normal">
                      ({t(`office.cranes.sizes.${c.size}`)}) ·{" "}
                      {c.isActive
                        ? t("office.cranes.active")
                        : t("office.cranes.inactive")}
                    </span>
                  </h2>
                  <p className="text-lg">
                    {[
                      t("office.cranes.limitWeight", {
                        n: (c.maxBoatWeightKg / 1000).toLocaleString(locale),
                      }),
                      c.maxBoatWidthCm !== null &&
                        t("office.cranes.limitWidth", {
                          n: (c.maxBoatWidthCm / 100).toLocaleString(locale),
                        }),
                      c.maxBoatLengthCm !== null &&
                        t("office.cranes.limitLength", {
                          n: (c.maxBoatLengthCm / 100).toLocaleString(locale),
                        }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-lg">
                    {t("office.cranes.priceLine", {
                      amount: formatKroner(
                        c.nonResidentPriceOre,
                        i18n.language,
                      ),
                    })}
                    {" · "}
                    {t("office.cranes.slots")}: {c.slotsPerBooking}
                  </p>
                  <p
                    className={cn(
                      "text-base",
                      c.scheduleCount === 0
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                  >
                    {c.scheduleCount === 0
                      ? t("office.cranes.noSchedule")
                      : t("office.cranes.scheduleCount", {
                          count: c.scheduleCount,
                        })}
                    {" · "}
                    {t("office.cranes.futureBookings", {
                      count: c.futureBookings,
                    })}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 text-base"
                  onClick={() => setEditing(c.id)}
                >
                  {t("office.cranes.edit")}
                </Button>
              </div>
            </li>
          ),
        )}
      </ul>

      <div className="mt-6 max-w-3xl">
        {editing === "new" ? (
          <CraneForm
            crane={null}
            cranes={cranes ?? []}
            onDone={() => setEditing(null)}
          />
        ) : (
          <Button
            size="lg"
            className="h-14 text-lg"
            onClick={() => setEditing("new")}
          >
            {t("office.cranes.add")}
          </Button>
        )}
      </div>
    </DefaultLayout>
  );
}

function CraneForm({
  crane,
  cranes,
  onDone,
}: {
  crane: CraneRow | null;
  cranes: CraneRow[];
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "da" ? "da-DK" : "en-GB";
  const num = (n: number) => n.toLocaleString(locale);
  const [name, setName] = useState(crane?.name ?? "");
  const [size, setSize] = useState<"SMALL" | "BIG">(crane?.size ?? "SMALL");
  const [weight, setWeight] = useState(
    crane ? num(crane.maxBoatWeightKg / 1000) : "",
  );
  const [width, setWidth] = useState(
    crane?.maxBoatWidthCm ? num(crane.maxBoatWidthCm / 100) : "",
  );
  const [length, setLength] = useState(
    crane?.maxBoatLengthCm ? num(crane.maxBoatLengthCm / 100) : "",
  );
  const [price, setPrice] = useState(
    crane ? String(crane.nonResidentPriceOre / 100) : "",
  );
  const [slots, setSlots] = useState(String(crane?.slotsPerBooking ?? 1));
  const [isActive, setIsActive] = useState(crane?.isActive ?? true);
  const [copyFrom, setCopyFrom] = useState<string>(cranes[0]?.id ?? "");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const weightKg = Math.round(Number(weight.replace(",", ".")) * 1000);
    // Width and length are optional: empty = no limit.
    const widthCm = width.trim() ? parseMetresToCm(width) : null;
    const lengthCm = length.trim() ? parseMetresToCm(length) : null;
    const priceOre = Math.round(Number(price.replace(",", ".") || "0") * 100);
    const slotsN = Number(slots);
    if (
      !name.trim() ||
      !(weightKg >= 100) ||
      (widthCm !== null && !(widthCm >= 50)) ||
      (lengthCm !== null && !(lengthCm >= 100)) ||
      !(priceOre >= 0) ||
      !(slotsN >= 1 && slotsN <= 8)
    ) {
      setError(true);
      return;
    }
    setError(false);
    setBusy(true);
    try {
      await saveCrane({
        id: crane?.id,
        name,
        size,
        maxBoatWeightKg: weightKg,
        maxBoatWidthCm: widthCm,
        maxBoatLengthCm: lengthCm,
        nonResidentPriceOre: priceOre,
        slotsPerBooking: slotsN,
        isActive,
        copyScheduleFrom: !crane && copyFrom ? copyFrom : undefined,
      });
      onDone();
    } catch {
      setError(true);
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="border-primary bg-card flex flex-col gap-6 rounded-lg border-2 p-4 sm:p-6"
      noValidate
    >
      {!crane && (
        <h2 className="text-xl font-semibold">{t("office.cranes.newTitle")}</h2>
      )}
      <Field id="crane-name" label={t("office.cranes.name")}>
        <input
          id="crane-name"
          className={bigInputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field id="crane-size" label={t("office.cranes.size")}>
        <div
          role="radiogroup"
          id="crane-size"
          className="grid gap-3 sm:grid-cols-2"
        >
          {(["SMALL", "BIG"] as const).map((s) => (
            <ChoiceButton
              key={s}
              selected={size === s}
              onClick={() => setSize(s)}
            >
              {t(`office.cranes.sizes.${s}`)}
            </ChoiceButton>
          ))}
        </div>
      </Field>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field id="crane-weight" label={t("office.cranes.maxWeight")}>
          <input
            id="crane-weight"
            inputMode="decimal"
            className={bigInputClass}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
        </Field>
        <Field
          id="crane-width"
          label={t("office.cranes.maxWidth")}
          hint={t("office.cranes.noLimitHint")}
        >
          <input
            id="crane-width"
            inputMode="decimal"
            className={bigInputClass}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
          />
        </Field>
        <Field
          id="crane-length"
          label={t("office.cranes.maxLength")}
          hint={t("office.cranes.noLimitHint")}
        >
          <input
            id="crane-length"
            inputMode="decimal"
            className={bigInputClass}
            value={length}
            onChange={(e) => setLength(e.target.value)}
          />
        </Field>
        <Field
          id="crane-price"
          label={t("office.cranes.price")}
          hint={t("office.cranes.priceHint")}
        >
          <input
            id="crane-price"
            inputMode="decimal"
            className={bigInputClass}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </Field>
      </div>
      <Field
        id="crane-slots"
        label={t("office.cranes.slots")}
        hint={t("office.cranes.slotsHint")}
      >
        <input
          id="crane-slots"
          inputMode="numeric"
          className={`${bigInputClass} sm:max-w-32`}
          value={slots}
          onChange={(e) => setSlots(e.target.value)}
        />
      </Field>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 text-lg">
        <input
          type="checkbox"
          className="size-6"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
        />
        {t("office.cranes.active")}
      </label>
      {!crane && cranes.length > 0 && (
        <Field id="crane-copy" label={t("office.cranes.copySchedule")}>
          <select
            id="crane-copy"
            className={bigInputClass}
            value={copyFrom}
            onChange={(e) => setCopyFrom(e.target.value)}
          >
            {cranes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="">{t("office.cranes.noCopy")}</option>
          </select>
        </Field>
      )}
      {error && (
        <p role="alert" className="text-destructive text-lg">
          {t("office.cranes.invalid")}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          size="lg"
          className="h-14 text-lg"
          disabled={busy}
        >
          {t("office.cranes.save")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-14 text-lg"
          onClick={onDone}
        >
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
