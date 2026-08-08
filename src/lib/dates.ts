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

/**
 * Calendar months between two dates, ignoring day-of-month.
 * 31 Jan -> 1 Feb counts as 1.
 */
export function monthsBetween(fromISO: string, toISO: string): number {
  return differenceInCalendarMonths(fromISODate(toISO), fromISODate(fromISO));
}

/**
 * Months actually completed — the monthly anniversary must have been reached.
 * 31 Jan -> 1 Feb counts as 0; 31 Jan -> 28 Feb counts as 1 (Feb has no 31st,
 * so the anniversary clamps to the last day).
 *
 * This is the one to use for "how many RD instalments have been paid" and
 * "how long has this deposit been running". `monthsBetween` would credit an
 * instalment a day early.
 */
export function completedMonthsBetween(fromISO: string, toISO: string): number {
  const from = fromISODate(fromISO);
  const to = fromISODate(toISO);
  if (to < from) return -completedMonthsBetween(toISO, fromISO);

  let months = differenceInCalendarMonths(to, from);
  while (months > 0 && addMonths(from, months) > to) months--;
  return months;
}

export function daysBetween(fromISO: string, toISO: string): number {
  return differenceInCalendarDays(fromISODate(toISO), fromISODate(fromISO));
}

/**
 * Fractional years, measured in whole calendar months plus a day remainder.
 *
 * NOT days / 365.2425. That average-Gregorian-year approach makes
 * 2026-01-01 -> 2027-01-01 come out as 0.99934 years, so a 1-year quarterly FD
 * compounds 3.997 times instead of 4 and matures ~5 rupees light on a 1 lakh
 * deposit. Anchoring to calendar months makes whole-year and whole-month
 * tenures exact, which is what a bank's own calculator does.
 */
export function yearsBetween(fromISO: string, toISO: string): number {
  const from = fromISODate(fromISO);
  const to = fromISODate(toISO);
  if (to < from) return -yearsBetween(toISO, fromISO);

  const months = completedMonthsBetween(fromISO, toISO);
  const anchor = addMonths(from, months);
  const nextAnchor = addMonths(from, months + 1);

  const spanDays = differenceInCalendarDays(nextAnchor, anchor);
  const extraDays = differenceInCalendarDays(to, anchor);
  const fraction = spanDays > 0 ? extraDays / spanDays : 0;

  return (months + fraction) / 12;
}

export { addDays, addMonths, addYears };

/** The last `count` month keys ending at `endKey`, oldest first. */
export function recentMonthKeys(endKey: string, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) keys.push(shiftMonth(endKey, -i));
  return keys;
}
