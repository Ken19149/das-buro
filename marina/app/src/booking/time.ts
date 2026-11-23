// Date/time helpers in the marina's time zone, without extra libraries.
//
// A "date key" is a local calendar date as "YYYY-MM-DD". In the DB, `@db.Date`
// columns hold the same date as midnight UTC (see schema.prisma conventions).

export type DateKey = string; // "2027-04-12"

/** Prisma `@db.Date` value → "YYYY-MM-DD". */
export function toDateKey(d: Date): DateKey {
  return d.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" → Prisma `@db.Date` value (midnight UTC). */
export function fromDateKey(key: DateKey): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

export function addDays(key: DateKey, days: number): DateKey {
  const d = fromDateKey(key);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateKey(d);
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(key: DateKey): number {
  const day = fromDateKey(key).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Today's local date in `timeZone`. */
export function todayKey(now: Date, timeZone: string): DateKey {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Local wall-clock time (date + minutes since local midnight) → UTC instant.
 * Correct across daylight-saving changes.
 */
export function localToUtc(
  key: DateKey,
  minutes: number,
  timeZone: string,
): Date {
  const [y, m, d] = key.split("-").map(Number);
  const wallAsUtc = Date.UTC(
    y,
    m - 1,
    d,
    Math.floor(minutes / 60),
    minutes % 60,
  );
  let guess = wallAsUtc - zoneOffsetMs(new Date(wallAsUtc), timeZone);
  // Second pass fixes the guess when the offset differs at the real instant.
  guess = wallAsUtc - zoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** 570 → "09:30" */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
