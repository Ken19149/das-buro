import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import { getPricing, savePricing, useQuery } from "wasp/client/operations";
import { Link } from "react-router";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { Button } from "../client/components/ui/button";
import { cn } from "../client/utils";
import type { PricingData, SeasonRow } from "./pricing";

/** /admin/prices — prices, free lifts, seasons and booking rules. */
export function PricingPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery(getPricing);
  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.prices.title")} />
      <p className="text-muted-foreground mb-6 max-w-3xl text-lg">
        {t("office.prices.intro")}{" "}
        <Link to="/prices" target="_blank" className="text-primary underline">
          {t("office.prices.publicLink")}
        </Link>
      </p>
      {isLoading && <p className="text-lg">{t("common.loading")}</p>}
      {data && <PricingForm data={data} />}
    </DefaultLayout>
  );
}

const krToOre = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);
const oreToKr = (o: number) => String(o / 100).replace(".", ",");

function PricingForm({ data }: { data: PricingData }) {
  const { t } = useTranslation();
  const [f, setF] = useState({
    residentExtraLift: oreToKr(data.residentExtraLiftOre),
    freeLifts: String(data.freeLiftsPerYear),
    oneBooking: data.oneBookingPerBoat,
    english: data.englishEnabled,
    loginDays: String(data.loginHistoryDays),
    freeOff: data.freeLiftsInOffSeason,
    noShowFee: oreToKr(data.noShowFeeOre),
    deadline: String(data.changeDeadlineHours),
    horizon: String(data.bookingHorizonDays),
    refundPolicy: data.refundPolicy,
    feeCheck: data.membershipFeeCheck,
    feeMonth: data.membershipFeeDueMonth,
    feeDay: data.membershipFeeDueDay,
    phone: data.contactPhone ?? "",
    email: data.contactEmail ?? "",
    address: data.contactAddress ?? "",
    infoDa: data.priceInfoDa ?? "",
    infoEn: data.priceInfoEn ?? "",
  });
  const [cranes, setCranes] = useState(
    data.cranes.map((c) => ({ ...c, price: oreToKr(c.nonResidentPriceOre) })),
  );
  const [seasons, setSeasons] = useState<SeasonRow[]>(data.seasons);
  const [status, setStatus] = useState<"saved" | "invalid" | "error" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setStatus(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const nums = {
      residentExtraLiftOre: krToOre(f.residentExtraLift),
      noShowFeeOre: krToOre(f.noShowFee),
      freeLiftsPerYear: Number(f.freeLifts),
      changeDeadlineHours: Number(f.deadline),
      bookingHorizonDays: Number(f.horizon),
      loginHistoryDays: Number(f.loginDays),
    };
    const cranePrices = cranes.map((c) => ({
      id: c.id,
      nonResidentPriceOre: krToOre(c.price),
    }));
    const bad =
      Object.values(nums).some((n) => !Number.isInteger(n) || n < 0) ||
      cranePrices.some(
        (c) =>
          !Number.isInteger(c.nonResidentPriceOre) || c.nonResidentPriceOre < 0,
      ) ||
      seasons.some((s) => !s.name.trim());
    if (bad) return setStatus("invalid");
    setBusy(true);
    try {
      await savePricing({
        ...nums,
        freeLiftsInOffSeason: f.freeOff,
        oneBookingPerBoat: f.oneBooking,
        englishEnabled: f.english,
        refundPolicy: f.refundPolicy,
        membershipFeeCheck: f.feeCheck,
        membershipFeeDueMonth: f.feeMonth,
        membershipFeeDueDay: f.feeDay,
        contactPhone: f.phone || null,
        contactEmail: f.email || null,
        contactAddress: f.address || null,
        priceInfoDa: f.infoDa || null,
        priceInfoEn: f.infoEn || null,
        seasons: seasons.map(({ id: _id, ...s }) => s),
        cranes: cranePrices,
      });
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex max-w-3xl flex-col gap-8" noValidate>
      <Section
        title={t("office.prices.nonResident")}
        hint={t("office.prices.nonResidentHint")}
      >
        {cranes.map((c, i) => (
          <Money
            key={c.id}
            label={c.name}
            value={c.price}
            onChange={(v) => {
              setCranes((list) =>
                list.map((x, j) => (j === i ? { ...x, price: v } : x)),
              );
              setStatus(null);
            }}
          />
        ))}
      </Section>

      <Section
        title={t("office.prices.residents")}
        hint={t("office.prices.residentsHint")}
      >
        <NumberField
          label={t("office.prices.freeLifts")}
          value={f.freeLifts}
          onChange={(v) => set("freeLifts", v)}
        />
        <Money
          label={t("office.prices.extraLift")}
          value={f.residentExtraLift}
          onChange={(v) => set("residentExtraLift", v)}
        />
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={f.freeOff}
            onChange={(e) => set("freeOff", e.target.checked)}
          />
          {t("office.prices.freeOff")}
        </label>
      </Section>

      <Section
        title={t("office.prices.fee.title")}
        hint={t("office.prices.fee.hint")}
      >
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={f.feeCheck}
            onChange={(e) => set("feeCheck", e.target.checked)}
          />
          {t("office.prices.fee.check")}
        </label>
        {f.feeCheck && (
          <div className="flex flex-wrap items-center gap-3 text-lg">
            <span className="font-medium">{t("office.prices.fee.dueBy")}</span>
            <select
              aria-label={t("office.prices.fromDay")}
              className={cn(inputClass, "min-w-20 pr-9 pl-3")}
              value={f.feeDay}
              onChange={(e) => set("feeDay", Number(e.target.value))}
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}.
                </option>
              ))}
            </select>
            <select
              aria-label={t("office.prices.fromMonth")}
              className={cn(inputClass, "min-w-20 pr-9 pl-3")}
              value={f.feeMonth}
              onChange={(e) => set("feeMonth", Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {t(`office.prices.months.${n}`)}
                </option>
              ))}
            </select>
          </div>
        )}
      </Section>

      <Section
        title={t("office.prices.seasons")}
        hint={t("office.prices.seasonsHint")}
      >
        {seasons.map((s, i) => (
          <SeasonEditor
            key={i}
            season={s}
            onChange={(next) => {
              setSeasons((list) => list.map((x, j) => (j === i ? next : x)));
              setStatus(null);
            }}
            onRemove={() => {
              setSeasons((list) => list.filter((_, j) => j !== i));
              setStatus(null);
            }}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-12 self-start text-base"
          onClick={() =>
            setSeasons((list) => [
              ...list,
              { name: "", startMonth: 4, startDay: 1, endMonth: 5, endDay: 31 },
            ])
          }
        >
          + {t("office.prices.addSeason")}
        </Button>
      </Section>

      <Section title={t("office.prices.rules")}>
        <Money
          label={t("office.prices.noShowFee")}
          value={f.noShowFee}
          onChange={(v) => set("noShowFee", v)}
        />
        <NumberField
          label={t("office.prices.deadline")}
          value={f.deadline}
          onChange={(v) => set("deadline", v)}
        />
        <NumberField
          label={t("office.prices.horizon")}
          value={f.horizon}
          onChange={(v) => set("horizon", v)}
        />
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={f.oneBooking}
            onChange={(e) => set("oneBooking", e.target.checked)}
          />
          {t("office.prices.oneBooking")}
        </label>
        <label className="flex flex-col gap-1 text-lg">
          <span className="font-medium">{t("office.prices.refundPolicy")}</span>
          <select
            className="border-input bg-background h-12 rounded-md border px-3 text-lg"
            value={f.refundPolicy}
            onChange={(e) =>
              set("refundPolicy", e.target.value as typeof f.refundPolicy)
            }
          >
            <option value="NONE">{t("office.prices.refund.NONE")}</option>
            <option value="FULL_BEFORE_DEADLINE">
              {t("office.prices.refund.FULL_BEFORE_DEADLINE")}
            </option>
          </select>
        </label>
        <TextField
          label={t("office.prices.phone")}
          value={f.phone}
          onChange={(v) => set("phone", v)}
        />
        <TextField
          label={t("office.prices.email")}
          value={f.email}
          onChange={(v) => set("email", v)}
        />
        <TextField
          label={t("office.prices.address")}
          value={f.address}
          onChange={(v) => set("address", v)}
        />
      </Section>

      <Section
        title={t("office.prices.info")}
        hint={t("office.prices.infoHint")}
      >
        <TextArea
          label="Dansk"
          value={f.infoDa}
          onChange={(v) => set("infoDa", v)}
        />
        {f.english && (
          <TextArea
            label="English"
            value={f.infoEn}
            onChange={(v) => set("infoEn", v)}
          />
        )}
      </Section>

      <Section
        title={t("office.prices.system")}
        hint={t("office.prices.systemHint")}
      >
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={f.english}
            onChange={(e) => set("english", e.target.checked)}
          />
          {t("office.prices.english")}
        </label>
        <NumberField
          label={t("office.prices.loginDays")}
          value={f.loginDays}
          onChange={(v) => set("loginDays", v)}
        />
      </Section>

      <div className="bg-background sticky bottom-0 flex flex-wrap items-center gap-4 border-t py-4">
        <Button
          type="submit"
          size="lg"
          className="h-14 text-lg"
          disabled={busy}
        >
          {t("office.prices.save")}
        </Button>
        {status && (
          <p
            role={status === "saved" ? "status" : "alert"}
            className={cn(
              "text-lg font-medium",
              status === "saved" ? "text-green-800" : "text-destructive",
            )}
          >
            {status === "saved"
              ? `✓ ${t("office.prices.saved")}`
              : status === "invalid"
                ? t("office.prices.invalid")
                : t("common.somethingWentWrong")}
          </p>
        )}
      </div>
    </form>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-border bg-card rounded-lg border p-4 sm:p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      {hint && <p className="text-muted-foreground mt-1 text-base">{hint}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

const inputClass =
  "border-input bg-background h-12 rounded-md border px-3 text-lg";

function Money(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-3 text-lg">
      <span className="min-w-56 font-medium">{props.label}</span>
      <span className="flex items-center gap-2">
        <input
          inputMode="decimal"
          className={cn(inputClass, "w-32 text-right")}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        kr.
      </span>
    </label>
  );
}

function NumberField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-3 text-lg">
      <span className="min-w-56 font-medium">{props.label}</span>
      <input
        inputMode="numeric"
        className={cn(inputClass, "w-24 text-right")}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-lg">
      <span className="font-medium">{props.label}</span>
      <input
        className={inputClass}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function TextArea(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-lg">
      <span className="font-medium">{props.label}</span>
      <textarea
        rows={6}
        className="border-input bg-background rounded-md border p-3 text-base"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function SeasonEditor({
  season: s,
  onChange,
  onRemove,
}: {
  season: SeasonRow;
  onChange: (s: SeasonRow) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  const select = (
    value: number,
    opts: number[],
    label: (n: number) => string,
    on: (n: number) => void,
    aria: string,
  ) => (
    <select
      aria-label={aria}
      className={cn(inputClass, "min-w-20 pr-9 pl-3")}
      value={value}
      onChange={(e) => on(Number(e.target.value))}
    >
      {opts.map((n) => (
        <option key={n} value={n}>
          {label(n)}
        </option>
      ))}
    </select>
  );
  const monthName = (m: number) => t(`office.prices.months.${m}`);
  return (
    <div className="border-border flex flex-col gap-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          aria-label={t("office.prices.seasonName")}
          placeholder={t("office.prices.seasonName")}
          className={cn(inputClass, "flex-1")}
          value={s.name}
          onChange={(e) => onChange({ ...s, name: e.target.value })}
        />
        <Button
          type="button"
          variant="ghost"
          className="text-destructive h-12"
          onClick={onRemove}
        >
          {t("office.prices.removeSeason")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-lg">
        {select(
          s.startDay,
          days,
          String,
          (n) => onChange({ ...s, startDay: n }),
          t("office.prices.fromDay"),
        )}
        {select(
          s.startMonth,
          months,
          monthName,
          (n) => onChange({ ...s, startMonth: n }),
          t("office.prices.fromMonth"),
        )}
        <span>–</span>
        {select(
          s.endDay,
          days,
          String,
          (n) => onChange({ ...s, endDay: n }),
          t("office.prices.toDay"),
        )}
        {select(
          s.endMonth,
          months,
          monthName,
          (n) => onChange({ ...s, endMonth: n }),
          t("office.prices.toMonth"),
        )}
      </div>
    </div>
  );
}
