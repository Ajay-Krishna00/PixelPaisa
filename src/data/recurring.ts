import { addDays, addMonths, addYears, startOfMonth } from "date-fns";
import { db } from "./db";
import { insertRow, updateRow } from "./repo";
import type { Frequency, RecurringRule } from "./types";
import { clampToMonthDay, fromISODate, toISODate, today } from "@/lib/dates";

/**
 * Recurring transactions are materialised on the CLIENT, on app open.
 *
 * There is no server in this app, so there is no cron. The alternative was a
 * Supabase pg_cron job, which would have worked but would have put business
 * logic somewhere the repo can't see and the user can't debug. Instead each
 * rule carries `next_run_on`, and every app open catches up on whatever is due
 * — including months the app wasn't opened at all.
 *
 * Two devices can obviously both try to catch up on the same morning. Three
 * things stop that from double-charging you:
 *   1. a local check against Dexie before inserting,
 *   2. the `(recurring_rule_id, occurred_on)` unique index in Postgres,
 *   3. sync.ts treating the resulting 23505 as "someone beat me to it" and
 *      discarding the duplicate rather than retrying.
 */

/** Runaway guard: a malformed rule must not spin forever. */
const MAX_OCCURRENCES_PER_RULE = 240;

/**
 * The next due date after `cursor`.
 *
 * Monthly stepping is anchored to the start of the month, not to the previous
 * occurrence. If it were anchored to the occurrence, a rule set to the 31st
 * would land on Feb 28, then Mar 28, then Apr 28 — silently walking backwards
 * and never returning to the 31st. Anchoring to the month keeps it at
 * "the 31st, or the last day if the month is shorter".
 */
export function nextOccurrence(cursorISO: string, rule: RecurringRule): string {
  const d = fromISODate(cursorISO);
  const freq: Frequency = rule.frequency;

  if (freq === "weekly") return toISODate(addDays(d, 7));

  const day = rule.day_of_month ?? d.getDate();

  if (freq === "monthly") {
    return toISODate(clampToMonthDay(addMonths(startOfMonth(d), 1), day));
  }

  // yearly
  return toISODate(clampToMonthDay(addYears(d, 1), day));
}

/** Every date a rule is due, from `next_run_on` through `asOf` inclusive. */
export function dueDates(rule: RecurringRule, asOf = today()): string[] {
  const dates: string[] = [];
  let cursor = rule.next_run_on;

  for (let i = 0; i < MAX_OCCURRENCES_PER_RULE; i++) {
    if (cursor > asOf) break;
    if (rule.end_date && cursor > rule.end_date) break;
    if (cursor >= rule.start_date) dates.push(cursor);
    cursor = nextOccurrence(cursor, rule);
  }

  return dates;
}

/** Where `next_run_on` should point once everything up to `asOf` is generated. */
export function advanceRunPointer(rule: RecurringRule, asOf = today()): string {
  let cursor = rule.next_run_on;
  for (let i = 0; i < MAX_OCCURRENCES_PER_RULE; i++) {
    if (cursor > asOf) break;
    cursor = nextOccurrence(cursor, rule);
  }
  return cursor;
}

export interface MaterialiseResult {
  created: number;
  rulesAdvanced: number;
}

/**
 * Generate every transaction that recurring rules owe us, up to today.
 * Safe to call on every app open — it is idempotent.
 */
export async function materialiseRecurring(
  userId: string,
  asOf = today(),
): Promise<MaterialiseResult> {
  const rules = await db.recurring_rules
    .where("user_id")
    .equals(userId)
    .toArray();

  let created = 0;
  let rulesAdvanced = 0;

  for (const rule of rules) {
    if (rule.deleted_at !== null || !rule.is_active) continue;
    if (rule.end_date && rule.next_run_on > rule.end_date) continue;

    const dates = dueDates(rule, asOf);
    if (dates.length === 0) continue;

    // What this rule has already produced locally, so a second app open in the
    // same day doesn't queue a duplicate that the server would then reject.
    const existing = await db.transactions
      .where("recurring_rule_id")
      .equals(rule.id)
      .toArray();
    const alreadyOn = new Set(existing.map((t) => t.occurred_on));

    for (const date of dates) {
      if (alreadyOn.has(date)) continue;
      await insertRow("transactions", userId, {
        category_id: rule.category_id,
        kind: rule.kind,
        amount: rule.amount,
        note: rule.note,
        occurred_on: date,
        recurring_rule_id: rule.id,
      });
      created++;
    }

    const advanced = advanceRunPointer(rule, asOf);
    if (advanced !== rule.next_run_on) {
      await updateRow("recurring_rules", rule.id, { next_run_on: advanced });
      rulesAdvanced++;
    }
  }

  return { created, rulesAdvanced };
}

/** Human-readable schedule, e.g. "MONTHLY ON THE 5TH". */
export function describeSchedule(rule: RecurringRule): string {
  const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  switch (rule.frequency) {
    case "weekly":
      return `WEEKLY ON ${WEEKDAYS[rule.day_of_week ?? 1]}`;
    case "monthly":
      return `MONTHLY ON THE ${ordinal(rule.day_of_month ?? 1)}`;
    case "yearly":
      return `YEARLY ON THE ${ordinal(rule.day_of_month ?? 1)}`;
  }
}

function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}TH`;
  switch (n % 10) {
    case 1:
      return `${n}ST`;
    case 2:
      return `${n}ND`;
    case 3:
      return `${n}RD`;
    default:
      return `${n}TH`;
  }
}
