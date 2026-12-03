// Client-side formatting helpers for booking screens.
import type { TFunction } from "i18next";
import type { ExistingBooking } from "./operations";
import { formatMinutes, fromDateKey, type DateKey } from "./time";

export { formatMinutes };

export function localeFor(lang: string): string {
  return lang === "da" ? "da-DK" : "en-GB";
}

/** "tirsdag 24. november" / "Tuesday 24 November" */
export function formatDay(
  date: DateKey,
  lang: string,
  withYear = false,
): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC", // date keys are UTC midnight
  }).format(fromDateKey(date));
}

/** A real instant (e.g. a deadline) in the marina's time zone. */
export function formatInstant(d: Date, lang: string): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }).format(d);
}

export function formatClock(d: Date, lang: string): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }).format(d);
}

/** 80000 øre → "800" (amount for "{{amount}} kr.") */
export function formatKroner(ore: number, lang: string): string {
  return (ore / 100).toLocaleString(localeFor(lang), {
    minimumFractionDigits: ore % 100 === 0 ? 0 : 2,
  });
}

const KNOWN_ERRORS = [
  "NO_CRANE",
  "NOT_BOOKABLE",
  "FULL",
  "ALREADY_BOOKED",
  "BOAT_HAS_BOOKING",
  "NEEDS_WIDTH",
  "TOO_LATE_TO_CHANGE",
  "PRICE_DIFFERS",
  "HOLD_EXPIRED",
  "PAYMENT_NOT_NEEDED",
] as const;

/** Server booking error → translation key (or a generic message). */
export function bookingErrorKey(err: unknown): string {
  const e = err as { message?: string; data?: { code?: string } } | null;
  const code = e?.data?.code ?? e?.message;
  return KNOWN_ERRORS.includes(code as (typeof KNOWN_ERRORS)[number])
    ? `booking.errors.${code}`
    : "common.somethingWentWrong";
}

/** "tirsdag den 5. maj, kl. 12:00" for a boat's existing booking. */
export function existingBookingParams(
  e: ExistingBooking,
  t: TFunction,
  lang: string,
) {
  return {
    boat: e.boatName,
    date: formatDay(e.date, lang, true),
    time: t(e.timeIsFinal ? "booking.atTime" : "booking.aroundTime", {
      time: formatMinutes(e.startMinutes),
    }),
  };
}

/** Server booking error → the text to show, with the details it came with. */
export function bookingErrorText(
  err: unknown,
  t: TFunction,
  lang: string,
): string {
  type Data = { code?: string; existing?: ExistingBooking };
  const e = err as { data?: Data & { data?: Data } } | null;
  const existing = e?.data?.existing ?? e?.data?.data?.existing;
  return t(
    bookingErrorKey(err),
    existing ? existingBookingParams(existing, t, lang) : {},
  );
}
