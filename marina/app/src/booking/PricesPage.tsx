import { useTranslation } from "react-i18next";
import { getPriceInfo, useQuery } from "wasp/client/operations";
import { formatKroner } from "./format";

/** /prices — public page, generated from the prices and rules admins set. */
export function PricesPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const locale = lang === "da" ? "da-DK" : "en-GB";
  const { data, isLoading } = useQuery(getPriceInfo);
  const kr = (ore: number) => `${formatKroner(ore, lang)} kr.`;
  const num = (n: number) => n.toLocaleString(locale);
  const date = (d: number, m: number) =>
    t("prices.date", { day: d, month: t(`office.prices.months.${m}`) });
  const info =
    lang === "da" ? data?.priceInfoDa : data?.priceInfoEn ?? data?.priceInfoDa;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 text-lg sm:py-12">
      <h1 className="mb-6 text-3xl font-bold">{t("prices.title")}</h1>
      {isLoading && <p>{t("common.loading")}</p>}
      {data && (
        <div className="flex flex-col gap-8">
          <section>
            <h2 className="mb-3 text-2xl font-semibold">
              {t("prices.residents")}
            </h2>
            <p className="text-muted-foreground mb-3">
              {t("prices.residentsIntro")}
            </p>
            <dl className="divide-border border-border divide-y rounded-md border">
              <Row
                label={t("prices.fullPortFee")}
                value={t("prices.freeLifts", {
                  count: data.freeLiftsFullPortFee,
                })}
              />
              <Row
                label={t("prices.halfPortFee")}
                value={t("prices.freeLifts", {
                  count: data.freeLiftsHalfPortFee,
                })}
              />
              <Row
                label={t("prices.extraLift")}
                value={kr(data.residentExtraLiftOre)}
              />
            </dl>
          </section>

          <section>
            <h2 className="mb-3 text-2xl font-semibold">
              {t("prices.nonResidents")}
            </h2>
            <dl className="divide-border border-border divide-y rounded-md border">
              {data.cranes.map((c) => (
                <Row
                  key={c.name}
                  label={c.name}
                  value={kr(c.nonResidentPriceOre)}
                  sub={[
                    t("prices.upToWeight", {
                      n: num(c.maxBoatWeightKg / 1000),
                    }),
                    c.maxBoatWidthCm !== null &&
                      t("prices.upToWidth", { n: num(c.maxBoatWidthCm / 100) }),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                />
              ))}
            </dl>
          </section>

          {data.seasons.length > 0 && (
            <section>
              <h2 className="mb-3 text-2xl font-semibold">
                {t("prices.seasons")}
              </h2>
              <ul className="mb-3 flex flex-col gap-1">
                {data.seasons.map((s) => (
                  <li key={s.name}>
                    <span className="font-medium">{s.name}:</span>{" "}
                    {date(s.startDay, s.startMonth)} –{" "}
                    {date(s.endDay, s.endMonth)}
                  </li>
                ))}
              </ul>
              {!data.freeLiftsInOffSeason && (
                <p className="text-muted-foreground">{t("prices.offSeason")}</p>
              )}
            </section>
          )}

          <section>
            <h2 className="mb-3 text-2xl font-semibold">{t("prices.rules")}</h2>
            <ul className="flex list-disc flex-col gap-2 pl-6">
              <li>
                {t("prices.deadline", { hours: data.changeDeadlineHours })}
              </li>
              <li>{t(`prices.refund.${data.refundPolicy}`)}</li>
              <li>{t("prices.noShow", { amount: kr(data.noShowFeeOre) })}</li>
            </ul>
          </section>

          {info && (
            <section>
              <h2 className="mb-3 text-2xl font-semibold">
                {t("prices.more")}
              </h2>
              {info.split(/\n{2,}/).map((p, i) => (
                <p key={i} className="mb-3 whitespace-pre-line">
                  {p}
                </p>
              ))}
            </section>
          )}

          {(data.contactPhone || data.contactEmail) && (
            <p className="bg-muted rounded-md p-4">
              {t("prices.contact")}{" "}
              {[data.contactPhone, data.contactEmail]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      )}
    </main>
  );
}

function Row({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
      <dt>
        <div className="font-medium">{label}</div>
        {sub && <div className="text-muted-foreground text-base">{sub}</div>}
      </dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
