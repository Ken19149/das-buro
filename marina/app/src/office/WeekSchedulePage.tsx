import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import {
  getWeekSchedule,
  saveWeekSchedule,
  useQuery,
} from "wasp/client/operations";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { Button } from "../client/components/ui/button";
import { cn } from "../client/utils";
import type { WeekEntry, WeekSchedule } from "./schedule";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const PERIODS = ["MORNING", "AFTERNOON"] as const;
const DEFAULTS = {
  MORNING: { start: "08:00", end: "12:00" },
  AFTERNOON: { start: "12:00", end: "16:00" },
};

const toTime = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(
    2,
    "0",
  )}`;
const fromTime = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
};

type Cell = { open: boolean; start: string; end: string };
type Grid = Record<string, Cell>; // key: `${weekday}-${period}`

function toGrid(entries: WeekEntry[]): Grid {
  const grid: Grid = {};
  for (const d of WEEKDAYS)
    for (const p of PERIODS) {
      const e = entries.find((x) => x.weekday === d && x.period === p);
      grid[`${d}-${p}`] = e
        ? {
            open: true,
            start: toTime(e.startMinutes),
            end: toTime(e.endMinutes),
          }
        : { open: false, ...DEFAULTS[p] };
    }
  return grid;
}

/**
 * /admin/schedule — the normal week per crane. Operators adjust single days
 * in the day view; this is the pattern every week starts from.
 */
export function WeekSchedulePage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery(getWeekSchedule);
  const [craneId, setCraneId] = useState<string | null>(null);
  useEffect(() => {
    if (!craneId && data?.[0]) setCraneId(data[0].craneId);
  }, [craneId, data]);
  const crane = data?.find((c) => c.craneId === craneId);

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.schedule.title")} />
      <p className="text-muted-foreground mb-6 max-w-3xl text-lg">
        {t("office.schedule.intro")}
      </p>
      {isLoading && <p className="text-lg">{t("common.loading")}</p>}
      <div role="tablist" className="mb-6 flex flex-wrap gap-2">
        {data?.map((c) => (
          <Button
            key={c.craneId}
            role="tab"
            aria-selected={c.craneId === craneId}
            variant={c.craneId === craneId ? "default" : "outline"}
            size="lg"
            className="h-12 text-base"
            onClick={() => setCraneId(c.craneId)}
          >
            {c.craneName}
          </Button>
        ))}
      </div>
      {crane && <CraneWeek key={crane.craneId} crane={crane} />}
    </DefaultLayout>
  );
}

function CraneWeek({ crane }: { crane: WeekSchedule[number] }) {
  const { t } = useTranslation();
  const [grid, setGrid] = useState(() => toGrid(crane.entries));
  const [slot, setSlot] = useState(String(crane.slotMinutes));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"saved" | "invalid" | "error" | null>(
    null,
  );

  const update = (key: string, patch: Partial<Cell>) => {
    setGrid((g) => ({ ...g, [key]: { ...g[key], ...patch } }));
    setStatus(null);
  };

  const save = async () => {
    const slotMinutes = Number(slot);
    const entries: WeekEntry[] = [];
    for (const d of WEEKDAYS)
      for (const p of PERIODS) {
        const c = grid[`${d}-${p}`];
        if (!c.open) continue;
        const start = fromTime(c.start);
        const end = fromTime(c.end);
        if (!(end > start)) return setStatus("invalid");
        entries.push({
          weekday: d,
          period: p,
          startMinutes: start,
          endMinutes: end,
        });
      }
    if (!(slotMinutes >= 5 && slotMinutes <= 240)) return setStatus("invalid");
    setBusy(true);
    try {
      await saveWeekSchedule({ craneId: crane.craneId, slotMinutes, entries });
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl">
      <label className="mb-6 flex flex-wrap items-center gap-3 text-lg">
        <span className="font-medium">{t("office.schedule.slotMinutes")}</span>
        <input
          inputMode="numeric"
          className="border-input bg-background h-12 w-24 rounded-md border px-3 text-lg"
          value={slot}
          onChange={(e) => {
            setSlot(e.target.value);
            setStatus(null);
          }}
        />
        <span className="text-muted-foreground text-base">
          {t("office.schedule.slotHint")}
        </span>
      </label>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-base">
          <thead>
            <tr className="border-border border-b">
              <th className="p-3 font-semibold">{t("office.schedule.day")}</th>
              {PERIODS.map((p) => (
                <th key={p} className="p-3 font-semibold">
                  {t(`booking.periods.${p}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((d) => (
              <tr key={d} className="border-border border-b align-top">
                <td className="p-3 text-lg font-medium">
                  {t(`office.schedule.weekdays.${d}`)}
                </td>
                {PERIODS.map((p) => {
                  const key = `${d}-${p}`;
                  const c = grid[key];
                  return (
                    <td key={p} className="p-3">
                      <label className="mb-2 flex min-h-10 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-5"
                          checked={c.open}
                          onChange={(e) =>
                            update(key, { open: e.target.checked })
                          }
                        />
                        {c.open
                          ? t("office.schedule.open")
                          : t("office.schedule.closed")}
                      </label>
                      <div
                        className={cn(
                          "flex flex-wrap items-center gap-2",
                          !c.open && "hidden",
                        )}
                      >
                        <input
                          type="time"
                          step={300}
                          aria-label={t("office.day.from")}
                          className="border-input bg-background h-11 rounded-md border px-2 text-base"
                          value={c.start}
                          onChange={(e) =>
                            update(key, { start: e.target.value })
                          }
                        />
                        –
                        <input
                          type="time"
                          step={300}
                          aria-label={t("office.day.to")}
                          className="border-input bg-background h-11 rounded-md border px-2 text-base"
                          value={c.end}
                          onChange={(e) => update(key, { end: e.target.value })}
                        />
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {crane.datedEntries > 0 && (
        <p className="text-muted-foreground mt-4 text-base">
          {t("office.schedule.datedEntries", { count: crane.datedEntries })}
        </p>
      )}
      <p className="bg-muted mt-4 rounded-md p-3 text-base">
        {t("office.schedule.bookedDaysNote")}
      </p>
      {status && (
        <p
          role={status === "saved" ? "status" : "alert"}
          className={cn(
            "mt-4 text-lg font-medium",
            status === "saved" ? "text-green-800" : "text-destructive",
          )}
        >
          {status === "saved"
            ? `✓ ${t("office.schedule.saved")}`
            : status === "invalid"
              ? t("office.schedule.invalid")
              : t("common.somethingWentWrong")}
        </p>
      )}
      <Button
        size="lg"
        className="mt-4 h-14 text-lg"
        disabled={busy}
        onClick={save}
      >
        {t("office.schedule.save")}
      </Button>
    </div>
  );
}
