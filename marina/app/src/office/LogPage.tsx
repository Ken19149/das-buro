import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { type AuthUser } from "wasp/auth";
import { getAuditLog, useQuery } from "wasp/client/operations";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { Button } from "../client/components/ui/button";
import { describeDevice } from "../shared/device";
import { LOG_CATEGORIES } from "../shared/log";
import type { LogRow } from "./accounts";

type Category = (typeof LOG_CATEGORIES)[number];

/** /admin/log[?user=ID] — who did what, newest first. */
export function LogPage({ user }: { user: AuthUser }) {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const userId = params.get("user") ?? undefined;
  const [category, setCategory] = useState<Category | "">("");
  const [page, setPage] = useState(0);
  const { data, isLoading } = useQuery(getAuditLog, {
    page,
    ...(category ? { category } : {}),
    ...(userId ? { userId } : {}),
  });
  const fmt = new Intl.DateTimeFormat(
    i18n.language === "da" ? "da-DK" : "en-GB",
    {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Europe/Copenhagen",
    },
  );

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.log.title")} />
      <p className="text-muted-foreground mb-4 max-w-3xl text-lg">
        {t("office.log.intro")}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          aria-label={t("office.log.category")}
          className="border-input bg-background h-12 rounded-md border pr-10 pl-3 text-base"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as Category | "");
            setPage(0);
          }}
        >
          <option value="">{t("office.log.all")}</option>
          {LOG_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`office.log.categories.${c}`)}
            </option>
          ))}
        </select>
        {userId && (
          <Button
            variant="outline"
            size="lg"
            className="h-12 text-base"
            onClick={() => {
              setParams({});
              setPage(0);
            }}
          >
            {t("office.log.oneUser")} ✕
          </Button>
        )}
      </div>

      {isLoading && <p className="text-lg">{t("common.loading")}</p>}
      {data && data.rows.length === 0 && (
        <p className="text-lg">{t("office.log.empty")}</p>
      )}
      {data && data.rows.length > 0 && (
        <div className="border-border bg-card overflow-x-auto rounded-sm border">
          <table className="w-full text-left text-base">
            <thead className="border-border border-b">
              <tr>
                <th className="p-3 font-semibold">{t("office.log.when")}</th>
                <th className="p-3 font-semibold">{t("office.log.who")}</th>
                <th className="p-3 font-semibold">{t("office.log.what")}</th>
                <th className="p-3 font-semibold">{t("office.log.about")}</th>
                <th className="p-3 font-semibold">{t("office.log.details")}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr
                  key={r.id}
                  className="border-border border-b align-top last:border-0"
                >
                  <td className="p-3 whitespace-nowrap tabular-nums">
                    {fmt.format(new Date(r.createdAt))}
                  </td>
                  <td className="p-3">
                    {r.actor ? (
                      <>
                        <div>{r.actor.name}</div>
                        <div className="text-muted-foreground text-sm">
                          {t(`office.users.roles.${r.actor.role}`)}
                        </div>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        {t("office.log.system")}
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-medium">
                    {t(`office.log.actions.${r.action.replace(/\./g, "_")}`, {
                      defaultValue: r.action,
                    })}
                  </td>
                  <td className="p-3">{r.subject ?? "—"}</td>
                  <td className="text-muted-foreground max-w-md p-3 text-sm break-words">
                    <Details
                      data={r.data}
                      isLogin={r.action.startsWith("login.")}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="mt-4 flex items-center gap-3">
          <Button
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            {t("office.users.prev")}
          </Button>
          <span>
            {t("office.users.page", { page: page + 1, total: data.totalPages })}
          </span>
          <Button
            variant="outline"
            disabled={page + 1 >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("office.users.next")}
          </Button>
        </div>
      )}
    </DefaultLayout>
  );
}

/** Compact "key: value" lines; {from, to} pairs read as "from → to". */
function Details({
  data,
  isLogin,
}: {
  data: LogRow["data"];
  isLogin: boolean;
}) {
  const { t, i18n } = useTranslation();
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  if (isLogin) {
    const text = (v: unknown) => (typeof v === "string" ? v : null);
    const ua = text(data.userAgent);
    const rows = [
      [
        "device",
        ua && describeDevice(ua, i18n.language === "en" ? "en" : "da"),
      ],
      ["place", text(data.place)],
      ["ip", text(data.ip)],
    ] as const;
    return (
      <ul title={ua ?? undefined}>
        {rows.map(
          ([key, value]) =>
            value && (
              <li key={key}>
                <span className="font-medium">{t(`office.log.${key}`)}</span>:{" "}
                {value}
              </li>
            ),
        )}
      </ul>
    );
  }
  const show = (v: unknown): string =>
    v === null || v === undefined
      ? "—"
      : typeof v === "object"
        ? JSON.stringify(v)
        : String(v);
  return (
    <ul>
      {Object.entries(data).map(([k, v]) => (
        <li key={k}>
          <span className="font-medium">{k}</span>:{" "}
          {v &&
          typeof v === "object" &&
          !Array.isArray(v) &&
          "from" in v &&
          "to" in v
            ? `${show(v.from)} → ${show(v.to)}`
            : show(v)}
        </li>
      ))}
    </ul>
  );
}
