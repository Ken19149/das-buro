import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  changeBooking,
  createBooking,
  getAvailability,
  getMyBookings,
  getMyProfile,
  startCheckout,
  useQuery,
} from "wasp/client/operations";
import { FeeNotice } from "../membership/FeeNotice";
import { ChoiceButton } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { cn } from "../client/utils";
import type { Availability, Period } from "./engine";
import {
  bookingErrorText,
  existingBookingParams,
  formatDay,
  formatInstant,
  formatKroner,
  formatMinutes,
} from "./format";
import type { DayAvailability } from "./operations";
import { MonthCalendar } from "./MonthCalendar";
import { addDays, localToUtc, type DateKey } from "./time";

const DAYS_PER_PAGE = 14;
const BOOKABLE: Availability[] = ["AVAILABLE", "FEW_LEFT"];

type Selection = { date: DateKey; period: Period };
/** The chosen half-day, with the day it came from (list or calendar). */
type Chosen = Selection & { day: DayAvailability };

/**
 * /book            new booking
 * /book?change=ID  move an existing booking to another day (same boat)
 */
export function BookPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const changeId = params.get("change");

  const { data: profile } = useQuery(getMyProfile);
  const { data: mine } = useQuery(getMyBookings, undefined, {
    enabled: !!changeId,
  });
  const changing = changeId
    ? mine?.bookings.find((b) => b.id === changeId)
    : undefined;

  const [boatId, setBoatId] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState<DateKey | null>(null);
  const [selected, setSelected] = useState<Chosen | null>(null);
  // "list" = the next days; "calendar" = month view for booking far ahead.
  // The marina wants the month calendar first (people plan months ahead).
  const [view, setView] = useState<"list" | "calendar">("calendar");
  const [errorText, setErrorText] = useState<string | null>(null);

  // Default boat: the one being moved, or the first boat.
  useEffect(() => {
    if (boatId) return;
    if (changing) setBoatId(changing.boatId);
    else if (!changeId && profile?.boats[0]) setBoatId(profile.boats[0].id);
  }, [boatId, changing, changeId, profile]);

  const availability = useQuery(
    getAvailability,
    {
      boatId: boatId ?? "",
      fromDate: fromDate ?? "1970-01-01",
      days: DAYS_PER_PAGE,
    },
    { enabled: !!boatId },
  );
  const today = availability.data?.today;
  const start = fromDate ?? today;
  // One upcoming booking per boat: show it instead of letting people pick a
  // day first. Moving that booking is always possible.
  const existing = changeId ? null : availability.data?.existingBooking ?? null;
  const canPick = !!availability.data?.crane && !existing;

  if (!profile)
    return (
      <Shell>
        <p className="text-lg">{t("common.loading")}</p>
      </Shell>
    );

  if (selected && boatId && availability.data) {
    const { day, ...selection } = selected;
    const boat = profile.boats.find((b) => b.id === boatId)!;
    return (
      <Shell>
        <ConfirmStep
          selection={selection}
          day={day}
          boatName={boat.name}
          craneName={availability.data.crane?.name ?? ""}
          deadlineHours={availability.data.changeDeadlineHours}
          mode={changeId ? "move" : "new"}
          onBack={() => setSelected(null)}
          onSubmit={async (note) => {
            setErrorText(null);
            try {
              if (changeId) {
                await changeBooking({ bookingId: changeId, ...selection });
                navigate(`/bookings?changed=${changeId}`);
                return;
              }
              const res = await createBooking({
                boatId,
                ...selection,
                customerNote: note || undefined,
              });
              if (!res.needsPayment) {
                navigate(`/bookings?booked=${res.bookingId}`);
                return;
              }
              const { url } = await startCheckout({
                bookingId: res.bookingId,
                lang: lang === "en" ? "en" : "da",
              });
              window.location.assign(url);
            } catch (err) {
              setErrorText(bookingErrorText(err, t, lang));
              setSelected(null);
              void availability.refetch();
              throw err;
            }
          }}
        />
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="mb-2 text-3xl font-bold">{t("booking.title")}</h1>
      {changing && (
        <p className="bg-muted mb-6 rounded-md p-4 text-lg">
          {t("booking.changingFrom", {
            date: `${formatDay(changing.date, lang)}, ${t(
              `booking.periods.${changing.period}`,
            ).toLowerCase()}`,
          })}
        </p>
      )}
      {errorText && (
        <p
          role="alert"
          className="border-destructive text-destructive mb-6 rounded-md border-2 p-4 text-lg font-medium"
        >
          {errorText}
        </p>
      )}

      {!changeId && profile.boats.length > 1 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-semibold">
            {t("booking.chooseBoat")}
          </h2>
          <div role="radiogroup" className="flex flex-col gap-3">
            {profile.boats.map((b) => (
              <ChoiceButton
                key={b.id}
                selected={b.id === boatId}
                onClick={() => {
                  setBoatId(b.id);
                  setSelected(null);
                }}
              >
                {b.name}
              </ChoiceButton>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-1 text-xl font-semibold">{t("booking.chooseDay")}</h2>
        {availability.data && (
          <p className="text-muted-foreground mb-5 text-lg">
            {t("booking.dayIntro", {
              hours: availability.data.changeDeadlineHours,
            })}{" "}
            <Link to="/prices" className="text-primary underline">
              {t("booking.seePrices")}
            </Link>
          </p>
        )}

        {availability.isLoading && (
          <p className="text-lg">{t("common.loading")}</p>
        )}
        {availability.data?.needsWidth && (
          <div className="mb-4 rounded-md border-2 border-blue-500 bg-blue-50 p-4 text-lg text-blue-950">
            <p className="mb-3 font-medium">{t("booking.needsWidth")}</p>
            <Link to="/account">
              <Button size="lg" className="h-14 text-lg">
                {t("booking.toAccount")}
              </Button>
            </Link>
          </div>
        )}
        {availability.data &&
          !availability.data.crane &&
          !availability.data.needsWidth && (
            <p className="rounded-md bg-blue-50 p-4 text-lg text-blue-950">
              {t("booking.noCrane")}
            </p>
          )}
        {existing && (
          <div className="mb-4 rounded-md border-2 border-blue-700 bg-blue-50 p-4 text-lg text-blue-950">
            <p className="mb-3 font-medium">
              {t("booking.existing", existingBookingParams(existing, t, lang))}
            </p>
            <Link to="/bookings">
              <Button size="lg" className="h-14 text-lg">
                {t("booking.toMyBookings")}
              </Button>
            </Link>
          </div>
        )}
        {availability.data?.unpaidFeeYear && profile.fee?.overdue && (
          <div className="mb-3">
            <FeeNotice fee={profile.fee} />
          </div>
        )}
        {availability.data?.freeLifts?.map((f) => (
          <p
            key={f.year}
            className="mb-3 rounded-md bg-green-50 p-3 text-lg text-green-950"
          >
            {t("booking.freeLiftsLeft", {
              count: f.left,
              allowance: f.allowance,
              year: f.year,
            })}
          </p>
        ))}

        {canPick && today && boatId && (
          <div
            role="radiogroup"
            aria-label={t("booking.calendar.view")}
            className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3"
          >
            <ChoiceButton
              selected={view === "calendar"}
              onClick={() => setView("calendar")}
            >
              {t("booking.calendar.month")}
            </ChoiceButton>
            <ChoiceButton
              selected={view === "list"}
              onClick={() => setView("list")}
            >
              {t("booking.calendar.list")}
            </ChoiceButton>
          </div>
        )}

        {view === "calendar" &&
          canPick &&
          availability.data &&
          today &&
          boatId && (
            <MonthCalendar
              key={boatId}
              boatId={boatId}
              today={today}
              horizonEnd={availability.data.horizonEnd}
              isCurrent={(date, p) =>
                changing?.date === date && changing.period === p
              }
              onPick={(date, period, day) => setSelected({ date, period, day })}
            />
          )}

        {view === "list" && canPick && (
          <ul className="flex flex-col gap-4">
            {availability.data?.days.map((day) => (
              <DayRow
                key={day.date}
                day={day}
                isCurrent={(p) =>
                  changing?.date === day.date && changing.period === p
                }
                onPick={(period) =>
                  setSelected({ date: day.date, period, day })
                }
              />
            ))}
          </ul>
        )}

        {view === "list" && start && today && canPick && (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {start > today && (
              <Button
                variant="outline"
                size="lg"
                className="h-14 flex-1 text-lg"
                onClick={() =>
                  setFromDate(
                    addDays(start, -DAYS_PER_PAGE) < today
                      ? today
                      : addDays(start, -DAYS_PER_PAGE),
                  )
                }
              >
                ← {t("booking.earlier")}
              </Button>
            )}
            <Button
              variant="outline"
              size="lg"
              className="h-14 flex-1 text-lg"
              onClick={() => setFromDate(addDays(start, DAYS_PER_PAGE))}
            >
              {t("booking.later")} →
            </Button>
          </div>
        )}
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      {children}
    </main>
  );
}

export function DayRow({
  day,
  isCurrent,
  onPick,
}: {
  day: DayAvailability;
  isCurrent: (p: Period) => boolean;
  onPick: (p: Period) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const allClosed = Object.values(day.periods).every(
    (p) => p.status === "CLOSED",
  );

  if (allClosed) {
    return (
      <li className="text-muted-foreground px-1 text-base">
        <span className="inline-block first-letter:uppercase">
          {formatDay(day.date, lang)}
        </span>{" "}
        – {t("booking.closedDay")}
      </li>
    );
  }

  return (
    <li className="border-border rounded-lg border p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xl font-semibold first-letter:uppercase">
          {formatDay(day.date, lang)}
        </h3>
        <span className="text-lg">
          {day.priceOre === 0
            ? day.freeLift
              ? t("booking.freeLift")
              : t("booking.free")
            : t("booking.price", {
                amount: formatKroner(day.priceOre, lang),
              })}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["MORNING", "AFTERNOON"] as const).map((period) => {
          const p = day.periods[period];
          const bookable = BOOKABLE.includes(p.status) && !isCurrent(period);
          return (
            <button
              key={period}
              type="button"
              disabled={!bookable}
              onClick={() => onPick(period)}
              className={cn(
                "flex min-h-16 flex-col items-start justify-center rounded-md border-2 px-4 py-2 text-left transition-colors",
                bookable
                  ? "border-primary hover:bg-primary hover:text-primary-foreground"
                  : "border-input bg-muted text-muted-foreground cursor-not-allowed",
              )}
            >
              <span className="text-lg font-semibold">
                {t(`booking.periods.${period}`)}
                {p.startMinutes !== null && p.endMinutes !== null && (
                  <span className="font-normal">
                    {" "}
                    {formatMinutes(p.startMinutes)}–
                    {formatMinutes(p.endMinutes)}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "text-base",
                  p.status === "FEW_LEFT" &&
                    bookable &&
                    "font-semibold text-blue-700",
                )}
              >
                {t(`booking.status.${p.status}`)}
              </span>
              {bookable && p.estimatedStartMinutes !== null && (
                <span className="text-base">
                  {t("booking.estimate", {
                    time: formatMinutes(p.estimatedStartMinutes),
                  })}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </li>
  );
}

function ConfirmStep({
  selection,
  day,
  boatName,
  craneName,
  deadlineHours,
  mode,
  onBack,
  onSubmit,
}: {
  selection: Selection;
  day: DayAvailability | undefined;
  boatName: string;
  craneName: string;
  deadlineHours: number;
  mode: "new" | "move";
  onBack: () => void;
  onSubmit: (note: string) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const p = day?.periods[selection.period];
  const price = day?.priceOre ?? 0;
  const needsPayment = mode === "new" && price > 0;

  const timeSentAt = useMemo(() => {
    if (p?.startMinutes == null) return null;
    const starts = localToUtc(
      selection.date,
      p.startMinutes,
      "Europe/Copenhagen",
    );
    return new Date(starts.getTime() - deadlineHours * 3600_000);
  }, [p?.startMinutes, selection.date, deadlineHours]);

  const rows: Array<[string, string]> = [
    [t("booking.confirm.date"), formatDay(selection.date, lang, true)],
    [
      t("booking.confirm.time"),
      t("booking.confirm.timeValue", {
        period: t(`booking.periods.${selection.period}`),
        start: p?.startMinutes != null ? formatMinutes(p.startMinutes) : "",
        end: p?.endMinutes != null ? formatMinutes(p.endMinutes) : "",
      }),
    ],
    ...(p?.estimatedStartMinutes != null
      ? [
          [
            t("booking.confirm.expected"),
            t("booking.confirm.expectedValue", {
              time: formatMinutes(p.estimatedStartMinutes),
            }),
          ] as [string, string],
        ]
      : []),
    [t("booking.confirm.boat"), boatName],
    [t("booking.confirm.crane"), craneName],
  ];
  if (mode === "new") {
    rows.push([
      t("booking.confirm.price"),
      price === 0
        ? day?.freeLift
          ? t("booking.freeLift")
          : t("booking.free")
        : t("booking.price", { amount: formatKroner(price, lang) }),
    ]);
  }

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">{t("booking.confirm.title")}</h1>
      <dl className="divide-border border-border mb-6 divide-y rounded-md border text-lg">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 px-4 py-3 sm:grid-cols-3">
            <dt className="text-muted-foreground font-medium">{label}</dt>
            <dd className="font-semibold first-letter:uppercase sm:col-span-2">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {timeSentAt && (
        <p className="bg-muted mb-6 rounded-md p-4 text-lg">
          {timeSentAt <= new Date()
            ? t("booking.confirm.timeInfoNow")
            : t("booking.confirm.timeInfo", {
                date: formatInstant(timeSentAt, lang),
              })}
        </p>
      )}
      {mode === "new" && (
        <div className="mb-8 flex flex-col gap-2">
          <label htmlFor="note" className="text-lg font-semibold">
            {t("booking.confirm.note")}
            <span className="text-muted-foreground ml-2 text-base font-normal">
              ({t("common.optional")})
            </span>
          </label>
          <textarea
            id="note"
            className="border-input bg-background focus-visible:ring-ring h-24 w-full rounded-md border px-4 py-3 text-lg focus-visible:outline-none focus-visible:ring-2"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}
      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          className="h-16 text-lg"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSubmit(note);
            } catch {
              setBusy(false);
            }
          }}
        >
          {busy && needsPayment
            ? t("booking.confirm.redirecting")
            : needsPayment
              ? t("booking.confirm.payButton", {
                  amount: formatKroner(price, lang),
                })
              : mode === "move"
                ? t("booking.confirm.moveButton")
                : t("booking.confirm.confirmButton")}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-14 text-lg"
          onClick={onBack}
          disabled={busy}
        >
          {t("booking.confirm.chooseAnother")}
        </Button>
      </div>
    </>
  );
}
