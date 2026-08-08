import {
  addDays,
  addMonths,
  addYears,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  endOfMonth,
  format,
  getDaysInMonth,
  parseISO,
  setDate,
  startOfMonth,
} from "date-fns";

/**
 * All dates in this app are LOCAL CALENDAR DAYS stored as `yyyy-MM-dd`, never
 * timestamps. An expense logged at 11pm IST belongs to that day, and must not
 * shift to the previous day because someone's browser serialised it as UTC.
 *
 * So: never `new Date(isoString)` on a date-only value (that parses as UTC
 * midnight and then renders in local time, off by a day west of Greenwich).
 * Always go through `fromISODate` below, which builds a local-midnight Date.
 */

/** `yyyy-MM-dd` for a Date, in the local timezone. */
export function toISODate(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

/** Parse `yyyy-MM-dd` to local midnight. */
export function fromISODate(s: string): Date {
  return parseISO(s);
}

export function today(): string {
  return toISODate(new Date());
}

/** `yyyy-MM` — the key every month-scoped query and cache uses. */
export function monthKey(d: Date | string): string {
  const date = typeof d === "string" ? fromISODate(d) : d;
  return format(date, "yyyy-MM");
}

export function monthKeyToDate(key: string): Date {
  return fromISODate(`${key}-01`);
}

/** Inclusive `yyyy-MM-dd` bounds of the month containing `key`. */
export function monthBounds(key: string): { from: string; to: string } {
  const d = monthKeyToDate(key);
  return { from: toISODate(startOfMonth(d)), to: toISODate(endOfMonth(d)) };
}

export function shiftMonth(key: string, delta: number): string {
  return monthKey(addMonths(monthKeyToDate(key), delta));
}

/** `AUG 2026` */
export function formatMonthLong(key: string): string {
  return format(monthKeyToDate(key), "MMM yyyy").toUpperCase();
}

/** `07 AUG` — the list row date. */
export function formatDayShort(iso: string): string {
  return format(fromISODate(iso), "dd MMM").toUpperCase();
}

/** `THU 07 AUG 2026` — the day-group header. */
export function formatDayFull(iso: string): string {
  return format(fromISODate(iso), "EEE dd MMM yyyy").toUpperCase();
}

/** `TODAY` / `YESTERDAY` / `07 AUG`, for recency in transaction lists. */
export function formatRelativeDay(iso: string): string {
  const diff = differenceInCalendarDays(new Date(), fromISODate(iso));
  if (diff === 0) return "TODAY";
  if (diff === 1) return "YESTERDAY";
  return formatDayShort(iso);
}

/**
 * Set a date to the Nth day of its month, clamped to the month's real length.
 * A rule set to "the 31st" fires on 28/29 Feb and 30 Apr rather than silently
 * rolling into the next month, which is what `setDate(d, 31)` would do.
 */
export function clampToMonthDay(d: Date, day: number): Date {
  return setDate(d, Math.min(day, getDaysInMonth(d)));
}

/** Whole months between two ISO dates (calendar months, not 30-day blocks). */
export function monthsBetween(fromISO: string, toISO: string): number {
  return differenceInCalendarMonths(fromISODate(toISO), fromISODate(fromISO));
}

export function daysBetween(fromISO: string, toISO: string): number {
  return differenceInCalendarDays(fromISODate(toISO), fromISODate(fromISO));
}

/** Fractional years between two dates, using 365.2425 days per year. */
export function yearsBetween(fromISO: string, toISO: string): number {
  return daysBetween(fromISO, toISO) / 365.2425;
}

export { addDays, addMonths, addYears };

/** The last `count` month keys ending at `endKey`, oldest first. */
export function recentMonthKeys(endKey: string, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) keys.push(shiftMonth(endKey, -i));
  return keys;
}
