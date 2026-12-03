import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getPriceInfo, useQuery } from "wasp/client/operations";
import { cradleText, weightText } from "../boats/boatText";
import { formatMinutes } from "../booking/format";
import { cn } from "../client/utils";
import { weightOptions } from "../shared/cranes";
import type { DaySchedule, ScheduleBlock, ScheduleBooking } from "./operations";

/** Height of one slot: room for three lines, in rem so it follows text size. */
const SLOT_REM = 5;

/** The hours shown for all cranes, so their columns line up. */
export function calendarRange(cranes: DaySchedule["cranes"]) {
  const open = cranes.flatMap((c) => c.blocks.filter((b) => !b.closed));
  if (open.length === 0) return null;
  const starts = open.flatMap((b) => [
    b.startMinutes,
    ...b.bookings.map((k) => k.startMinutes),
  ]);
  const ends = open.flatMap((b) => [
    b.endMinutes,
    ...b.bookings.map((k) => k.startMinutes + k.slotCount * b.slotMinutes),
  ]);
  return {
    from: Math.floor(Math.min(...starts) / 60) * 60,
    to: Math.ceil(Math.max(...ends) / 60) * 60,
    remPerMinute:
      SLOT_REM / Math.max(15, Math.min(...open.map((b) => b.slotMinutes))),
  };
}

export type CalendarRange = NonNullable<ReturnType<typeof calendarRange>>;

/** Minutes since midnight at the marina, updated every half minute. */
function useNowMinutes(timeZone: string) {
  const read = () => {
    const [h, m] = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    })
      .format(new Date())
      .split(":")
      .map(Number);
    return h * 60 + m;
  };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setNow(read()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** One crane's day as a time grid, like a calendar's day view. */
export function CraneColumn({
  blocks,
  range,
  isToday,
  timeZone,
  onOpen,
  onDone,
}: {
  blocks: ScheduleBlock[];
  range: CalendarRange;
  isToday: boolean;
  timeZone: string;
  onOpen: (bookingId: string) => void;
  onDone?: (bookingId: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const now = useNowMinutes(timeZone);
  const { from, to, remPerMinute } = range;
  const top = (minutes: number) => `${(minutes - from) * remPerMinute}rem`;
  const height = (minutes: number) => `${minutes * remPerMinute}rem`;
  const open = blocks.filter((b) => !b.closed);
  const hours = Array.from(
    { length: (to - from) / 60 + 1 },
    (_, i) => from + i * 60,
  );

  return (
    <div
      className="border-border bg-muted relative rounded-lg border"
      style={{ height: height(to - from) }}
    >
      {/* Open hours in white on the grey day, with a line per slot. */}
      {open.map((b) => (
        <div
          key={b.period}
          className="bg-card absolute right-0 left-16 overflow-hidden"
          style={{
            top: top(b.startMinutes),
            height: height(b.endMinutes - b.startMinutes),
          }}
        >
          {Array.from({ length: b.capacity }, (_, i) => (
            <div
              key={i}
              className="border-border/60 border-t border-dashed"
              style={{ height: height(b.slotMinutes) }}
            />
          ))}
        </div>
      ))}
      {hours.map((m, i) => (
        <div
          key={m}
          className="border-border pointer-events-none absolute inset-x-0 border-t"
          style={{ top: top(m) }}
        >
          {i < hours.length - 1 && (
            <span className="absolute top-1 left-2 text-base font-medium tabular-nums">
              {formatMinutes(m)}
            </span>
          )}
        </div>
      ))}
      {open.length === 0 && (
        <p className="text-muted-foreground absolute top-2 right-2 left-20 text-lg">
          {t("office.day.closed")}
        </p>
      )}
      <ol>
        {open.flatMap((block) =>
          block.bookings.map((b) => (
            <li
              key={b.id}
              className="absolute right-1 left-[4.25rem]"
              style={{
                top: `calc(${top(b.startMinutes)} + 1px)`,
                height: `calc(${height(
                  b.slotCount * block.slotMinutes,
                )} - 3px)`,
              }}
            >
              <CalendarBooking
                booking={b}
                endMinutes={b.startMinutes + b.slotCount * block.slotMinutes}
                onOpen={() => onOpen(b.id)}
                onDone={onDone && (() => onDone(b.id))}
              />
            </li>
          )),
        )}
      </ol>
      {isToday && now >= from && now <= to && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-14 border-t-2 border-red-600"
          style={{ top: top(now) }}
        >
          <span className="absolute -top-1.5 -left-1.5 size-3 rounded-full bg-red-600" />
        </div>
      )}
    </div>
  );
}

function CalendarBooking({
  booking: b,
  endMinutes,
  onOpen,
  onDone,
}: {
  booking: ScheduleBooking;
  endMinutes: number;
  onOpen: () => void;
  onDone?: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const { data: info } = useQuery(getPriceInfo);
  const [busy, setBusy] = useState(false);
  const warnings = [
    b.status === "HELD" || b.status === "NO_SHOW"
      ? t(`office.status.${b.status}`)
      : null,
    b.paymentStatus === "OFFICE" ? t("office.payment.OFFICE") : null,
    b.customer.unpaidFeeYear
      ? t("office.day.feeUnpaid", { year: b.customer.unpaidFeeYear })
      : null,
    b.customerNote || b.staffNote ? t("office.day.hasNote") : null,
  ].filter(Boolean);

  return (
    <div
      className={cn(
        "flex h-full overflow-hidden rounded-md border-l-8",
        b.status === "CONFIRMED" && "border-blue-700 bg-blue-100 text-blue-950",
        b.status === "HELD" &&
          "border-dashed border-blue-700 bg-blue-50 text-blue-950",
        b.status === "COMPLETED" &&
          "border-green-700 bg-green-100 text-green-950",
        b.status === "NO_SHOW" && "border-gray-500 bg-gray-200 text-gray-800",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer flex-col px-2 py-1 text-left leading-tight focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        {/* Name first: the place in the grid already shows the time, so that
            is what may be cut off with big phone text. */}
        <span className="block w-full truncate text-base font-bold">
          {b.status === "COMPLETED" && "✓ "}
          <span className={cn(b.status === "NO_SHOW" && "line-through")}>
            {b.boat.name}
          </span>
          {" · "}
          <span className="tabular-nums">
            {!b.timeIsFinal && `${t("office.day.approx")} `}
            {formatMinutes(b.startMinutes)}–{formatMinutes(endMinutes)}
          </span>
        </span>
        <span className="block w-full truncate text-base">
          <strong>
            {weightText(
              b.boat,
              weightOptions(info?.weightOptionsKg ?? []),
              t,
              i18n.language,
            )}
          </strong>
          {[b.boat.model, cradleText(b.boat, t), b.customer.name]
            .filter(Boolean)
            .map((x) => ` · ${x}`)
            .join("")}
        </span>
        <span className="block w-full truncate text-sm">
          {[...warnings, b.customer.phone].filter(Boolean).join(" · ")}
        </span>
      </button>
      {b.status === "CONFIRMED" && onDone && (
        <button
          type="button"
          disabled={busy}
          aria-label={`${t("office.day.done")}: ${b.boat.name}`}
          title={t("office.day.done")}
          onClick={async () => {
            setBusy(true);
            try {
              await onDone();
            } finally {
              setBusy(false);
            }
          }}
          className="m-1 flex w-12 shrink-0 cursor-pointer items-center justify-center rounded-md bg-green-700 text-white hover:bg-green-800 disabled:opacity-50"
        >
          <Check className="size-7" strokeWidth={3} />
        </button>
      )}
    </div>
  );
}
