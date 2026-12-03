import { ChevronLeft, ChevronRight, Phone, Printer } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type AuthUser } from "wasp/auth";
import {
  adjustDay,
  cancelBooking,
  getPriceInfo,
  getDaySchedule,
  setBookingOutcome,
  updateStaffNote,
  useQuery,
} from "wasp/client/operations";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import {
  bookingErrorKey,
  formatDay,
  formatKroner,
  formatMinutes,
} from "../booking/format";
import { addDays } from "../booking/time";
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
import { isAdmin } from "../shared/roles";
import { PERIODS, type Period } from "../booking/engine";
import type { ScheduleBlock, ScheduleBooking } from "./operations";
import { boatTypeText, cradleText, weightText } from "../boats/boatText";
import { useLocalStorage } from "../client/hooks/useLocalStorage";
import { weightOptions } from "../shared/cranes";
import { calendarRange, CraneColumn } from "./DayCalendar";

/** /admin?date=YYYY-MM-DD — the operators' day view (defaults to today). */
export function DayPage({ user }: { user: AuthUser }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const date = params.get("date") ?? undefined;
  const { data, isLoading } = useQuery(
    getDaySchedule,
    { date },
    { refetchInterval: 60_000 },
  );

  const [view, setView] = useLocalStorage<"calendar" | "list">(
    "office.day.view",
    "calendar",
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const range = data ? calendarRange(data.cranes) : null;
  // Looked up by id, so the dialog follows changes and closes by itself when
  // the booking is cancelled.
  const openBooking = data?.cranes
    .flatMap((c) => c.blocks.flatMap((b) => b.bookings))
    .find((b) => b.id === openId);

  const go = (d: string) =>
    setParams(data && d === data.today ? {} : { date: d });

  const dayRef = (craneId: string, period: Period): DayRef => ({
    craneId,
    date: data!.date,
    period,
    editable: data!.date >= data!.today,
  });
  const markDone = async (bookingId: string) => {
    setErrorKey(null);
    try {
      await setBookingOutcome({ bookingId, outcome: "COMPLETED" });
    } catch (err) {
      setErrorKey(bookingErrorKey(err));
    }
  };

  return (
    <DefaultLayout user={user}>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <Button
          variant="outline"
          size="lg"
          className="h-12"
          disabled={!data}
          onClick={() => data && go(addDays(data.date, -1))}
          aria-label={t("office.day.prev")}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-12 text-base"
          disabled={!data || data.date === data.today}
          onClick={() => data && go(data.today)}
        >
          {t("office.day.today")}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-12"
          disabled={!data}
          onClick={() => data && go(addDays(data.date, 1))}
          aria-label={t("office.day.next")}
        >
          <ChevronRight />
        </Button>
        <input
          type="date"
          className="border-input bg-background h-12 rounded-md border px-3 text-base"
          value={data?.date ?? ""}
          onChange={(e) => e.target.value && go(e.target.value)}
          aria-label={t("office.day.title")}
        />
        <div role="group" className="flex flex-wrap sm:ml-auto">
          {(["calendar", "list"] as const).map((v) => (
            <Button
              key={v}
              variant={view === v ? "default" : "outline"}
              size="lg"
              aria-pressed={view === v}
              className={cn(
                "h-12 text-base",
                v === "calendar" ? "rounded-r-none" : "rounded-l-none",
              )}
              onClick={() => setView(v)}
            >
              {t(`office.day.views.${v}`)}
            </Button>
          ))}
        </div>
        <Button
          variant="outline"
          size="lg"
          className="h-12 text-base"
          onClick={() => window.print()}
        >
          <Printer className="mr-2" />
          {t("office.day.print")}
        </Button>
      </div>

      {isLoading || !data ? (
        <p className="text-lg">{t("common.loading")}</p>
      ) : (
        <>
          <h1 className="mb-6 text-3xl font-bold first-letter:uppercase">
            {formatDay(data.date, lang, true)}
            {data.date === data.today && (
              <span className="text-muted-foreground ml-3 text-xl font-normal">
                ({t("office.day.today")})
              </span>
            )}
          </h1>
          {data.cranes.every((c) => c.blocks.length === 0) && (
            <p className="mb-6 text-lg">{t("office.day.noSchedule")}</p>
          )}
          {errorKey && (
            <p
              role="alert"
              className="text-destructive mb-4 text-lg font-medium"
            >
              {t(errorKey)}
            </p>
          )}
          {view === "calendar" && (
            // Each crane spans two rows (header, time grid) that cranes next to
            // each other share, so their hours line up. As many side by side
            // as fit, the rest below. Never its own scroll area: the page
            // already scrolls.
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] gap-x-6 gap-y-4 print:hidden">
              {data.cranes.map((crane) => (
                <div
                  key={crane.id}
                  className="row-span-2 grid min-w-0 grid-rows-subgrid"
                >
                  <section>
                    <h2 className="mb-2 text-2xl font-semibold">
                      {crane.name}
                    </h2>
                    <div className="flex flex-col gap-2">
                      {PERIODS.map((period) => {
                        const block = crane.blocks.find(
                          (b) => b.period === period,
                        );
                        const day = dayRef(crane.id, period);
                        return block ? (
                          <div
                            key={period}
                            className="border-border overflow-hidden rounded-lg border"
                          >
                            <BlockHeader block={block} day={day} compact />
                          </div>
                        ) : (
                          <OffPeriod key={period} day={day} />
                        );
                      })}
                    </div>
                  </section>
                  <div className="mb-8 2xl:mb-0">
                    {range && (
                      <CraneColumn
                        blocks={crane.blocks}
                        range={range}
                        isToday={data.date === data.today}
                        timeZone={data.timeZone}
                        onOpen={setOpenId}
                        // Not one tap away on days that haven't come yet.
                        onDone={data.date <= data.today ? markDone : undefined}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* The list is also what gets printed. */}
          <div
            className={cn(
              "grid gap-8 xl:grid-cols-2 print:block",
              view === "calendar" && "hidden",
            )}
          >
            {data.cranes.map((crane) => (
              <section
                key={crane.id}
                className={cn(
                  "print:mb-6 print:break-inside-avoid",
                  crane.blocks.length === 0 && "print:hidden",
                )}
              >
                <h2 className="mb-4 text-2xl font-semibold">{crane.name}</h2>
                <div className="flex flex-col gap-6">
                  {PERIODS.map((period) => {
                    const block = crane.blocks.find((b) => b.period === period);
                    const day = dayRef(crane.id, period);
                    return block ? (
                      <BlockCard
                        key={period}
                        block={block}
                        day={day}
                        canCancel={isAdmin(user)}
                      />
                    ) : (
                      <OffPeriod key={period} day={day} />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      <Dialog
        open={!!openBooking}
        onOpenChange={(open) => !open && setOpenId(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {openBooking?.boat.name}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {openBooking?.customer.name}
            </DialogDescription>
          </DialogHeader>
          {openBooking && (
            <ul>
              <BookingRow
                key={openBooking.id}
                booking={openBooking}
                canCancel={isAdmin(user)}
              />
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </DefaultLayout>
  );
}

type DayRef = {
  craneId: string;
  date: string;
  period: Period;
  editable: boolean;
};

/** A half-day without opening hours: staff can open it for this date only. */
function OffPeriod({ day }: { day: DayRef }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  return (
    <div className="border-border rounded-lg border border-dashed px-4 py-3 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground text-lg">
          {t(`booking.periods.${day.period}`)}: {t("office.day.noHours")}
        </span>
        {day.editable && !editing && (
          <Button
            variant="outline"
            size="lg"
            className="h-11 text-base"
            onClick={() => setEditing(true)}
          >
            {t("office.day.open")}
          </Button>
        )}
      </div>
      {editing && (
        <AdjustDayForm
          day={day}
          start={day.period === "MORNING" ? 480 : 720}
          end={day.period === "MORNING" ? 720 : 960}
          closed
          adjusted={false}
          note={null}
          onDone={() => setEditing(false)}
        />
      )}
    </div>
  );
}

const toTime = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(
    2,
    "0",
  )}`;
const fromTime = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
};

const ADJUST_ERRORS = [
  "DAY_HAS_BOOKINGS",
  "TOO_SHORT_FOR_BOOKINGS",
  "TIMES_ALREADY_SENT",
  "DAY_IN_PAST",
];

/** Change one half-day: other hours, closed, or back to the weekly schedule. */
function AdjustDayForm({
  day,
  start,
  end,
  closed,
  adjusted,
  note: initialNote,
  onDone,
}: {
  day: DayRef;
  start: number;
  end: number;
  closed: boolean;
  adjusted: boolean;
  note: string | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [from, setFrom] = useState(toTime(start));
  const [to, setTo] = useState(toTime(end));
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const send = async (mode: "hours" | "close" | "reset") => {
    const s = fromTime(from);
    const e = fromTime(to);
    if (mode === "hours" && !(e > s)) {
      setErrorKey("office.day.adjustErrors.INVALID_HOURS");
      return;
    }
    setBusy(true);
    setErrorKey(null);
    try {
      await adjustDay({
        craneId: day.craneId,
        date: day.date,
        period: day.period,
        mode,
        ...(mode === "hours" ? { startMinutes: s, endMinutes: e } : {}),
        note: note.trim() || undefined,
      });
      onDone();
    } catch (err) {
      const code =
        (err as { data?: { code?: string } })?.data?.code ??
        (err as Error)?.message;
      setErrorKey(
        code && ADJUST_ERRORS.includes(code)
          ? `office.day.adjustErrors.${code}`
          : "common.somethingWentWrong",
      );
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-3 text-base">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("office.day.from")}</span>
          <input
            type="time"
            step={300}
            className="border-input bg-background h-12 rounded-md border px-3 text-lg"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("office.day.to")}</span>
          <input
            type="time"
            step={300}
            className="border-input bg-background h-12 rounded-md border px-3 text-lg"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t("office.day.reason")}</span>
        <input
          className="border-input bg-background h-12 rounded-md border px-3 text-lg"
          value={note}
          maxLength={200}
          placeholder={t("office.day.reasonPlaceholder")}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {errorKey && (
        <p role="alert" className="text-destructive font-medium">
          {t(errorKey)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          className="h-12 text-base"
          disabled={busy}
          onClick={() => send("hours")}
        >
          {closed ? t("office.day.openWithHours") : t("office.day.saveHours")}
        </Button>
        {!closed && (
          <Button
            size="lg"
            variant="outline"
            className="text-destructive h-12 text-base"
            disabled={busy}
            onClick={() => send("close")}
          >
            {t("office.day.close")}
          </Button>
        )}
        {adjusted && (
          <Button
            size="lg"
            variant="outline"
            className="h-12 text-base"
            disabled={busy}
            onClick={() => send("reset")}
          >
            {t("office.day.reset")}
          </Button>
        )}
        <Button
          size="lg"
          variant="ghost"
          className="h-12 text-base"
          onClick={onDone}
        >
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}

/** A half-day's hours and how full it is, with "adjust this day". */
function BlockHeader({
  block,
  day,
  compact,
}: {
  block: ScheduleBlock;
  day: DayRef;
  /** One line above the calendar, where the bookings show the rest. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const used = block.bookings.length;
  return (
    <div
      className={cn(
        "bg-muted/50 border-border flex flex-wrap justify-between gap-2",
        compact
          ? "items-center px-3 py-2"
          : "items-baseline border-b px-4 py-3",
      )}
    >
      <h3 className={cn("font-semibold", compact ? "text-lg" : "text-xl")}>
        {t(`booking.periods.${block.period}`)}{" "}
        {block.closed ? (
          <span className="text-destructive">{t("office.day.closed")}</span>
        ) : (
          <>
            {formatMinutes(block.startMinutes)}–
            {formatMinutes(block.endMinutes)}
          </>
        )}
        {block.adjusted && (
          <span className="ml-2 rounded bg-blue-100 px-2 py-0.5 align-middle text-sm font-medium text-blue-900">
            {t("office.day.adjusted")}
          </span>
        )}
      </h3>
      {!block.closed && (
        <span className="text-muted-foreground text-base">
          {t("office.day.booked", { count: used, capacity: block.capacity })}
        </span>
      )}
      {block.note && <p className="w-full text-base">{block.note}</p>}
      {!block.closed && !compact && (
        <p className="text-muted-foreground w-full text-sm">
          {block.locked ? t("office.day.locked") : t("office.day.notLocked")}
        </p>
      )}
      {day.editable && !editing && (
        <Button
          variant="outline"
          size="lg"
          className={cn("h-11 text-base print:hidden", compact && "px-4")}
          onClick={() => setEditing(true)}
        >
          {t(compact ? "office.day.adjustShort" : "office.day.adjust")}
        </Button>
      )}
      {editing && (
        <div className="w-full print:hidden">
          <AdjustDayForm
            day={day}
            start={block.startMinutes}
            end={block.endMinutes}
            closed={block.closed}
            adjusted={block.adjusted}
            note={block.note}
            onDone={() => setEditing(false)}
          />
        </div>
      )}
    </div>
  );
}

function BlockCard({
  block,
  day,
  canCancel,
}: {
  block: ScheduleBlock;
  day: DayRef;
  canCancel: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        "border-border bg-card rounded-lg border print:break-inside-avoid",
        block.closed && "border-dashed",
      )}
    >
      <BlockHeader block={block} day={day} />
      {block.closed ? null : block.bookings.length === 0 ? (
        <p className="text-muted-foreground px-4 py-4 text-lg">
          {t("office.day.empty")}
        </p>
      ) : (
        <ol className="divide-border divide-y">
          {block.bookings.map((b) => (
            <BookingRow key={b.id} booking={b} canCancel={canCancel} />
          ))}
        </ol>
      )}
    </div>
  );
}

function BookingRow({
  booking: b,
  canCancel,
}: {
  booking: ScheduleBooking;
  canCancel: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [busy, setBusy] = useState(false);
  const { data: priceInfo } = useQuery(getPriceInfo);
  const [editingNote, setEditingNote] = useState(false);
  const [note, setNote] = useState(b.staffNote ?? "");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const finished = b.status === "COMPLETED" || b.status === "NO_SHOW";

  // Every button on the row: show what went wrong instead of failing silently.
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErrorKey(null);
    try {
      await fn();
    } catch (err) {
      setErrorKey(bookingErrorKey(err));
    } finally {
      setBusy(false);
    }
  };

  const paymentText =
    b.paymentStatus === "OFFICE"
      ? `${t("office.payment.OFFICE")} (${formatKroner(b.priceOre, lang)} kr.)`
      : t(`office.payment.${b.paymentStatus}`);

  return (
    <li className={cn("px-4 py-4", finished && "bg-muted/40")}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="w-20 shrink-0">
          <div
            className={cn(
              "text-2xl font-bold tabular-nums",
              finished && "text-muted-foreground line-through decoration-2",
            )}
          >
            {formatMinutes(b.startMinutes)}
          </div>
          {!b.timeIsFinal && (
            <div className="text-muted-foreground text-sm">
              {t("office.day.approx")}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold">
            {b.boat.name}
            <span className="text-muted-foreground ml-2 font-normal">
              {b.boat.model && `${b.boat.model} · `}
              {boatTypeText(b.boat, t)} ·{" "}
              {(b.boat.lengthCm / 100).toLocaleString(
                lang === "da" ? "da-DK" : "en-GB",
              )}{" "}
              m
              {b.boat.widthCm !== null &&
                ` × ${(b.boat.widthCm / 100).toLocaleString(
                  lang === "da" ? "da-DK" : "en-GB",
                )} m`}{" "}
              ·{" "}
              {weightText(
                b.boat,
                weightOptions(priceInfo?.weightOptionsKg ?? []),
                t,
                lang,
              )}
              {b.boat.registrationNumber && ` · ${b.boat.registrationNumber}`}
            </span>
          </div>
          {cradleText(b.boat, t) && (
            <div className="text-base">{cradleText(b.boat, t)}</div>
          )}
          <div className="text-base">
            {canCancel ? (
              <Link
                to={`/admin/users/${b.customer.id}`}
                className="text-primary font-medium underline"
              >
                {b.customer.name}
              </Link>
            ) : (
              b.customer.name
            )}
            <span className="text-muted-foreground ml-2 text-sm">
              {t("office.users.customerNo", { n: b.customer.customerNumber })}
            </span>
            {b.customer.phone && (
              <a
                href={`tel:${b.customer.phone.replace(/\s/g, "")}`}
                className="text-primary ml-3 inline-flex items-center gap-1 font-medium underline"
              >
                <Phone className="size-4" />
                {b.customer.phone}
              </a>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-2 text-sm">
            <Tag tone={b.customer.isMember ? "ok" : "neutral"}>
              {b.customer.isMember
                ? t("office.day.member")
                : t("office.day.guest")}
            </Tag>
            {b.customer.unpaidFeeYear && (
              <Tag tone="warn">
                {t("office.day.feeUnpaid", {
                  year: b.customer.unpaidFeeYear,
                })}
              </Tag>
            )}
            <Tag
              tone={
                b.paymentStatus === "PENDING" || b.paymentStatus === "OFFICE"
                  ? "warn"
                  : "neutral"
              }
            >
              {paymentText}
            </Tag>
            {b.status !== "CONFIRMED" && (
              <Tag tone={b.status === "COMPLETED" ? "ok" : "warn"}>
                {t(`office.status.${b.status}`)}
              </Tag>
            )}
            {b.bookedByStaff && (
              <Tag tone="neutral">{t("office.day.bookedByStaff")}</Tag>
            )}
            {b.customer.noShows > 0 && (
              <Tag tone="warn">
                {t("office.day.noShows", { count: b.customer.noShows })}
              </Tag>
            )}
            {b.status === "NO_SHOW" && b.noShowFeeOre !== null && (
              <Tag tone="warn">
                {t("office.day.noShowFee", {
                  amount: formatKroner(b.noShowFeeOre, lang),
                })}
              </Tag>
            )}
          </div>
          {b.customerNote && (
            <p className="mt-2 rounded-md bg-blue-50 p-2 text-base text-blue-950">
              <span className="font-semibold">
                {t("office.day.customerNote")}:
              </span>{" "}
              {b.customerNote}
            </p>
          )}
          {editingNote ? (
            <div className="mt-2 flex flex-col gap-2 print:hidden">
              <textarea
                className="border-input bg-background w-full rounded-md border p-2 text-base"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-label={t("office.day.staffNote")}
              />
              <Button
                size="sm"
                className="h-10 self-start"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await updateStaffNote({ bookingId: b.id, note });
                    setEditingNote(false);
                  })
                }
              >
                {t("office.day.saveNote")}
              </Button>
            </div>
          ) : (
            b.staffNote && (
              <p className="mt-2 rounded-md bg-blue-50 p-2 text-base text-blue-950">
                <span className="font-semibold">
                  {t("office.day.staffNote")}:
                </span>{" "}
                {b.staffNote}
              </p>
            )
          )}
        </div>
      </div>

      {errorKey && !confirmCancel && (
        <p
          role="alert"
          className="text-destructive mt-3 text-lg font-medium print:hidden"
        >
          {t(errorKey)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2 print:hidden">
        {b.status === "CONFIRMED" && (
          <>
            <Button
              size="lg"
              className="h-12 bg-green-700 text-base hover:bg-green-800"
              disabled={busy}
              onClick={() =>
                run(() =>
                  setBookingOutcome({ bookingId: b.id, outcome: "COMPLETED" }),
                )
              }
            >
              ✓ {t("office.day.done")}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 text-base"
              disabled={busy}
              onClick={() =>
                run(() =>
                  setBookingOutcome({ bookingId: b.id, outcome: "NO_SHOW" }),
                )
              }
            >
              {t("office.day.noShow")}
            </Button>
          </>
        )}
        {finished && (
          <Button
            size="lg"
            variant="outline"
            className="h-12 text-base"
            disabled={busy}
            onClick={() =>
              run(() =>
                setBookingOutcome({ bookingId: b.id, outcome: "CONFIRMED" }),
              )
            }
          >
            {t("office.day.undo")}
          </Button>
        )}
        {!editingNote && (
          <Button
            size="lg"
            variant="ghost"
            className="h-12 text-base"
            onClick={() => setEditingNote(true)}
          >
            {b.staffNote ? t("office.day.staffNote") : t("office.day.addNote")}
          </Button>
        )}
        {canCancel && (b.status === "CONFIRMED" || b.status === "HELD") && (
          <Button
            size="lg"
            variant="ghost"
            className="text-destructive h-12 text-base"
            onClick={() => setConfirmCancel(true)}
          >
            {t("office.day.cancel")}
          </Button>
        )}
      </div>

      <Dialog
        open={confirmCancel}
        onOpenChange={(open) => {
          setConfirmCancel(open);
          setErrorKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">
              {t("office.day.cancelTitle")}
            </DialogTitle>
            <DialogDescription className="text-lg">
              {formatMinutes(b.startMinutes)} · {b.boat.name} ·{" "}
              {b.customer.name}
              <span className="mt-3 block">{t("office.day.cancelText")}</span>
            </DialogDescription>
          </DialogHeader>
          {errorKey && (
            <p role="alert" className="text-destructive text-lg font-medium">
              {t(errorKey)}
            </p>
          )}
          <DialogFooter className="flex flex-col gap-3 sm:flex-col">
            <Button
              variant="destructive"
              size="lg"
              className="h-14 text-lg"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await cancelBooking({ bookingId: b.id });
                  setConfirmCancel(false);
                })
              }
            >
              {t("office.day.cancelYes")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-14 text-lg"
              onClick={() => {
                setConfirmCancel(false);
                setErrorKey(null);
              }}
            >
              {t("office.day.cancelNo")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

function Tag({
  tone,
  children,
}: {
  tone: "ok" | "warn" | "neutral";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 font-medium",
        tone === "ok" && "bg-green-100 text-green-900",
        tone === "warn" && "bg-blue-100 text-blue-900",
        tone === "neutral" && "bg-muted text-foreground",
      )}
    >
      {children}
    </span>
  );
}
