import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import {
  getCranes,
  getPriceInfo,
  removeCrane,
  saveCrane,
  saveWeightOptions,
  useQuery,
} from "wasp/client/operations";
import { weightOptionLabel } from "../boats/boatText";
import { weightOptions } from "../shared/cranes";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { parseMetresToCm } from "../onboarding/schemas";
import { bigInputClass, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../client/components/ui/dialog";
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
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-12 text-base"
                    onClick={() => setEditing(c.id)}
                  >
                    {t("office.cranes.edit")}
                  </Button>
                  <RemoveCraneButton crane={c} />
                </div>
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

      <WeightOptionsSection />
    </DefaultLayout>
  );
}

function RemoveCraneButton({ crane }: { crane: CraneRow }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const blocked = crane.futureBookings > 0;
  return (
    <>
      <Button
        variant="ghost"
        size="lg"
        className="text-destructive h-12 text-base"
        onClick={() => {
          setFailed(false);
          setOpen(true);
        }}
      >
        {t("office.cranes.remove")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {t("office.cranes.removeTitle", { name: crane.name })}
            </DialogTitle>
            <DialogDescription className="text-lg">
              {blocked
                ? t("office.cranes.removeBlocked", {
                    count: crane.futureBookings,
                  })
                : t("office.cranes.removeText")}
            </DialogDescription>
          </DialogHeader>
          {failed && (
            <p role="alert" className="text-destructive text-lg font-medium">
              {t("common.somethingWentWrong")}
            </p>
          )}
          <DialogFooter className="flex flex-col gap-3 sm:flex-col">
            {!blocked && (
              <Button
                variant="destructive"
                size="lg"
                className="h-14 text-lg"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setFailed(false);
                  try {
                    await removeCrane({ id: crane.id });
                    setOpen(false);
                  } catch {
                    setFailed(true);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("office.cranes.removeYes")}
              </Button>
            )}
            <Button
              variant="outline"
              size="lg"
              className="h-14 text-lg"
              onClick={() => setOpen(false)}
            >
              {t("common.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * The weight choices owners pick from in the boat form ("0–3 ton",
 * "3–6 ton", …). The office types the upper limits in tonnes. Choices no crane
 * can lift are pointed out.
 */
function WeightOptionsSection() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { data } = useQuery(getPriceInfo);
  const { data: cranes } = useQuery(getCranes);
  const strongestKg = Math.max(
    0,
    ...(cranes ?? []).filter((c) => c.isActive).map((c) => c.maxBoatWeightKg),
  );
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; key: string } | null>(
    null,
  );
  if (!data) return null;

  const toText = (kg: number[]) =>
    kg
      .map((k) =>
        (k / 1000).toLocaleString(lang === "en" ? "en-GB" : "da-DK", {
          maximumFractionDigits: 2,
        }),
      )
      .join("; ");
  const value = text ?? toText(data.weightOptionsKg);
  // "2; 5; 8" or "2,5; 5" → kg. Semicolons or spaces separate; comma is decimal.
  const parsed = value
    .split(/[;\s]+/)
    .filter(Boolean)
    .map((p) => Math.round(Number(p.replace(",", ".")) * 1000));
  const valid =
    parsed.length > 0 &&
    parsed.length <= 12 &&
    parsed.every((n) => Number.isFinite(n) && n >= 100 && n <= 100_000);

  return (
    <section className="border-border mt-12 max-w-3xl border-t pt-8">
      <h2 className="mb-2 text-2xl font-semibold">
        {t("office.weights.title")}
      </h2>
      <p className="text-muted-foreground mb-4 text-lg">
        {t("office.weights.intro")}
      </p>
      <Field
        id="weight-options"
        label={t("office.weights.label")}
        hint={t("office.weights.hint")}
        error={!valid ? "office.weights.invalid" : undefined}
      >
        <input
          id="weight-options"
          className={bigInputClass}
          value={value}
          inputMode="decimal"
          onChange={(e) => {
            setText(e.target.value);
            setMessage(null);
          }}
        />
      </Field>
      {valid && (
        <div className="mt-4">
          <p className="mb-2 text-lg font-medium">
            {t("office.weights.preview")}
          </p>
          <ul className="flex flex-wrap gap-2">
            {weightOptions(parsed).map((o) => (
              <li
                key={o.maxKg}
                className="border-input rounded-md border px-3 py-2 text-base"
              >
                {weightOptionLabel(o, t, lang)}
                {cranes && o.maxKg > strongestKg && (
                  <span className="text-destructive block font-medium">
                    {t("office.weights.noCrane")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={cn(
            "mt-4 text-lg font-medium",
            message.ok ? "text-green-800" : "text-destructive",
          )}
        >
          {t(message.key)}
        </p>
      )}
      <Button
        size="lg"
        className="mt-4 h-14 text-lg"
        disabled={!valid || busy || text === null}
        onClick={async () => {
          setBusy(true);
          try {
            await saveWeightOptions({ weightOptionsKg: parsed });
            setText(null);
            setMessage({ ok: true, key: "office.weights.saved" });
          } catch {
            setMessage({ ok: false, key: "common.somethingWentWrong" });
          } finally {
            setBusy(false);
          }
        }}
      >
        {t("common.save")}
      </Button>
    </section>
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
