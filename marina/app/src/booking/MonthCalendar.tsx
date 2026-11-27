import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAvailability, useQuery } from "wasp/client/operations";
import { Button } from "../client/components/ui/button";
import { cn } from "../client/utils";
import type { Availability, Period } from "./engine";
import type { DayAvailability } from "./operations";
import { addDays, isoWeekday, type DateKey } from "./time";
import { DayRow } from "./BookPage";

const BOOKABLE: Availability[] = ["AVAILABLE", "FEW_LEFT"];

/** "2027-04" → first day, number of days. */
function monthInfo(month: string) {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${month}-01` as DateKey, days };
}

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0",
  )}`;
}

/** Best status of the day's two half-days, for colouring the calendar. */
function dayStatus(day: DayAvailability | undefined): Availability {
  if (!day) return "PAST";
  const s = Object.values(day.periods).map((p) => p.status);
  if (s.includes("AVAILABLE")) return "AVAILABLE";
  if (s.includes("FEW_LEFT")) return "FEW_LEFT";
  if (s.includes("FULL")) return "FULL";
  return s.includes("CLOSED") ? "CLOSED" : "PAST";
}

/**
 * Month view of the booking page, for people who plan months ahead: pick a
 * month, tap a day with free times, then choose morning or afternoon.
 */
export function MonthCalendar({
  boatId,
  today,
  horizonEnd,
  isCurrent,
  onPick,
}: {
  boatId: string;
  today: DateKey;
  horizonEnd: DateKey;
  isCurrent: (date: DateKey, p: Period) => boolean;
  onPick: (date: DateKey, p: Period, day: DayAvailability) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en-GB" : "da-DK";
  const [month, setMonth] = useState(today.slice(0, 7));
  const [chosen, setChosen] = useState<DateKey | null>(null);

  // With big phone text a 7-column grid no longer fits: measure a sample day
  // number and fall back to a plain list of the month's free days.
  const boxRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const probe = probeRef.current;
    if (!box || !probe) return;
    const check = () => {
      // each cell: "28" + padding + border, plus the gaps between columns
      const need = 7 * (probe.offsetWidth + 12) + 6 * 4;
      setCompact(box.clientWidth < need);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(box);
    ro.observe(probe);
    return () => ro.disconnect();
  }, []);

  const { first, days } = monthInfo(month);
  const from = first < today ? today : first;
  const last = addDays(first, days - 1);
  const until = last > horizonEnd ? horizonEnd : last;
  const count =
    until >= from
      ? Math.round((Date.parse(until) - Date.parse(from)) / 86_400_000) + 1
      : 0;

  const { data, isLoading } = useQuery(
    getAvailability,
    { boatId, fromDate: from, days: Math.max(1, count) },
    { enabled: count > 0 },
  );
  const byDate = new Map(
    (count > 0 ? data?.days ?? [] : []).map((d) => [d.date, d]),
  );
  const chosenDay = chosen ? byDate.get(chosen) : undefined;

  const monthName = new Date(`${first}T12:00:00Z`).toLocaleDateString(lang, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  // Monday-first week day names
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(lang, {
      weekday: "short",
      timeZone: "UTC",
    }),
  );
  const blanks = isoWeekday(first) - 1;
  const canPrev = month > today.slice(0, 7);
  const canNext = shiftMonth(month, 1) <= horizonEnd.slice(0, 7);

  const dates = Array.from({ length: days }, (_, i) => addDays(first, i));
  const dayLabel = (date: DateKey) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString(lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
  const pickedRow = (day: DayAvailability) => (
    <DayRow
      day={day}
      isCurrent={(p) => isCurrent(day.date, p)}
      onPick={(p) => onPick(day.date, p, day)}
    />
  );

  return (
    <div ref={boxRef} className="relative">
      <span
        ref={probeRef}
        aria-hidden
        className="invisible absolute top-0 left-0 text-lg font-bold"
      >
        28
      </span>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="lg"
          className="size-14 shrink-0"
          disabled={!canPrev}
          aria-label={t("booking.calendar.prevMonth")}
          onClick={() => {
            setMonth(shiftMonth(month, -1));
            setChosen(null);
          }}
        >
          <ChevronLeft className="size-6" />
        </Button>
        <h3
          className={cn(
            "min-w-0 flex-1 text-center text-xl font-semibold first-letter:uppercase sm:text-2xl",
            // big text: month name on its own line, arrows below it
            compact && "order-first basis-full",
          )}
        >
          {monthName}
        </h3>
        <Button
          variant="outline"
          size="lg"
          className="size-14 shrink-0"
          disabled={!canNext}
          aria-label={t("booking.calendar.nextMonth")}
          onClick={() => {
            setMonth(shiftMonth(month, 1));
            setChosen(null);
          }}
        >
          <ChevronRight className="size-6" />
        </Button>
      </div>

      {compact ? (
        <ul className="flex flex-col gap-3">
          {dates
            .filter((d) => BOOKABLE.includes(dayStatus(byDate.get(d))))
            .map((date) => {
              const day = byDate.get(date)!;
              const status = dayStatus(day);
              const open = chosen === date;
              return (
                <Fragment key={date}>
                  <li>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setChosen(open ? null : date)}
                      className={cn(
                        "flex w-full flex-wrap items-baseline justify-between gap-x-3 rounded-lg border-2 px-4 py-3 text-left text-lg",
                        open
                          ? "border-primary bg-primary text-primary-foreground font-bold"
                          : "border-primary/60 hover:bg-primary/10 font-semibold",
                      )}
                    >
                      <span className="first-letter:uppercase">
                        {dayLabel(date)}
                      </span>
                      {status === "FEW_LEFT" && (
                        <span className="text-base font-normal">
                          {t("booking.status.FEW_LEFT")}
                        </span>
                      )}
                    </button>
                  </li>
                  {open && pickedRow(day)}
                </Fragment>
              );
            })}
          {!isLoading &&
            count > 0 &&
            !dates.some((d) => BOOKABLE.includes(dayStatus(byDate.get(d)))) && (
              <li className="text-lg">{t("booking.calendar.noneThisMonth")}</li>
            )}
        </ul>
      ) : (
        <div
          role="grid"
          aria-label={monthName}
          className="grid grid-cols-7 gap-1 sm:gap-2"
        >
          {weekdays.map((w) => (
            <div
              key={w}
              className="text-muted-foreground pb-1 text-center text-sm font-semibold uppercase"
            >
              {w.replace(".", "")}
            </div>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <div key={`b${i}`} />
          ))}
          {dates.map((date, i) => {
            const status = dayStatus(byDate.get(date));
            const bookable = BOOKABLE.includes(status);
            return (
              <button
                key={date}
                type="button"
                disabled={!bookable}
                aria-pressed={chosen === date}
                aria-label={`${dayLabel(date)}: ${t(
                  `booking.status.${status}`,
                )}`}
                onClick={() => setChosen(date)}
                className={cn(
                  "flex aspect-square min-h-11 flex-col items-center justify-center rounded-md border-2 text-lg transition-colors",
                  chosen === date
                    ? "border-primary bg-primary text-primary-foreground font-bold"
                    : bookable
                      ? "border-primary/60 hover:bg-primary/10 font-semibold"
                      : "text-muted-foreground border-transparent",
                  status === "FULL" && "line-through",
                  date === today && chosen !== date && "underline",
                )}
              >
                {i + 1}
                {status === "FEW_LEFT" && chosen !== date && (
                  <span
                    aria-hidden
                    className="mt-0.5 size-1.5 rounded-full bg-blue-600"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {!compact && (
        <p className="text-muted-foreground mt-3 text-base">
          {t("booking.calendar.legend")}
        </p>
      )}
      {isLoading && <p className="mt-3 text-lg">{t("common.loading")}</p>}

      {!compact && chosenDay && (
        <ul className="mt-6">{pickedRow(chosenDay)}</ul>
      )}
    </div>
  );
}
