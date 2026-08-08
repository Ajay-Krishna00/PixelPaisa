import { beforeEach, describe, expect, it } from "vitest";
import {
  advanceRunPointer,
  dueDates,
  materialiseRecurring,
  nextOccurrence,
} from "./recurring";
import { db } from "./db";
import { insertRow } from "./repo";
import type { RecurringRule } from "./types";

/**
 * Recurring transactions are the one place this app can silently corrupt
 * someone's finances — a duplicated rent entry is a 12,000 rupee lie. These
 * tests exist to make double-generation a test failure rather than a bug
 * report.
 */

function rule(over: Partial<RecurringRule>): RecurringRule {
  return {
    id: "r1",
    user_id: "u1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    deleted_at: null,
    category_id: null,
    kind: "expense",
    amount: 12000,
    note: "Rent",
    frequency: "monthly",
    day_of_month: 1,
    day_of_week: null,
    start_date: "2026-01-01",
    end_date: null,
    next_run_on: "2026-01-01",
    is_active: true,
    ...over,
  };
}

describe("nextOccurrence", () => {
  it("steps one month and keeps the day", () => {
    expect(nextOccurrence("2026-03-15", rule({ day_of_month: 15 }))).toBe("2026-04-15");
  });

  it("clamps a 31st rule to the last day of a shorter month", () => {
    expect(nextOccurrence("2026-01-31", rule({ day_of_month: 31 }))).toBe("2026-02-28");
    expect(nextOccurrence("2026-03-31", rule({ day_of_month: 31 }))).toBe("2026-04-30");
  });

  it("returns to the 31st after a short month instead of walking backwards", () => {
    // The bug this guards: anchoring the step to the previous occurrence makes
    // a 31st rule land on Feb 28, then Mar 28, then Apr 28 — permanently drifted.
    const r = rule({ day_of_month: 31 });
    expect(nextOccurrence("2026-02-28", r)).toBe("2026-03-31");
  });

  it("handles February in a leap year", () => {
    expect(nextOccurrence("2028-01-31", rule({ day_of_month: 31 }))).toBe("2028-02-29");
  });

  it("steps 7 days for weekly rules", () => {
    expect(
      nextOccurrence("2026-08-06", rule({ frequency: "weekly", day_of_month: null })),
    ).toBe("2026-08-13");
  });

  it("steps a year for yearly rules", () => {
    expect(
      nextOccurrence("2026-04-10", rule({ frequency: "yearly", day_of_month: 10 })),
    ).toBe("2027-04-10");
  });
});

describe("dueDates", () => {
  it("generates every missed month for a rule left unopened", () => {
    const dates = dueDates(rule({ next_run_on: "2026-01-01" }), "2026-04-15");
    expect(dates).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
  });

  it("generates nothing when the next run is in the future", () => {
    expect(dueDates(rule({ next_run_on: "2026-12-01" }), "2026-08-08")).toEqual([]);
  });

  it("stops at the end date", () => {
    const dates = dueDates(
      rule({ next_run_on: "2026-01-01", end_date: "2026-03-01" }),
      "2026-08-08",
    );
    expect(dates).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
  });

  it("is bounded so a malformed rule cannot spin forever", () => {
    const dates = dueDates(
      rule({ frequency: "weekly", next_run_on: "1990-01-01" }),
      "2026-08-08",
    );
    expect(dates.length).toBeLessThanOrEqual(240);
  });
});

describe("advanceRunPointer", () => {
  it("lands on the first date after today", () => {
    expect(advanceRunPointer(rule({ next_run_on: "2026-01-01" }), "2026-04-15")).toBe(
      "2026-05-01",
    );
  });

  it("leaves a future pointer untouched", () => {
    expect(advanceRunPointer(rule({ next_run_on: "2026-12-01" }), "2026-08-08")).toBe(
      "2026-12-01",
    );
  });
});

describe("materialiseRecurring", () => {
  beforeEach(async () => {
    await Promise.all([db.transactions.clear(), db.recurring_rules.clear(), db.outbox.clear()]);
  });

  it("creates one transaction per missed occurrence and advances the rule", async () => {
    const id = await insertRow("recurring_rules", "u1", {
      category_id: null,
      kind: "expense",
      amount: 12000,
      note: "Rent",
      frequency: "monthly",
      day_of_month: 1,
      day_of_week: null,
      start_date: "2026-01-01",
      end_date: null,
      next_run_on: "2026-01-01",
      is_active: true,
    });

    const result = await materialiseRecurring("u1", "2026-03-15");

    expect(result.created).toBe(3);
    const rows = await db.transactions.toArray();
    expect(rows.map((r) => r.occurred_on).sort()).toEqual([
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
    ]);
    expect(rows.every((r) => r.amount === 12000)).toBe(true);

    const stored = await db.recurring_rules.get(id);
    expect(stored?.next_run_on).toBe("2026-04-01");
  });

  it("is idempotent — a second run on the same day creates nothing", async () => {
    await insertRow("recurring_rules", "u1", {
      category_id: null,
      kind: "expense",
      amount: 500,
      note: "Netflix",
      frequency: "monthly",
      day_of_month: 5,
      day_of_week: null,
      start_date: "2026-01-05",
      end_date: null,
      next_run_on: "2026-01-05",
      is_active: true,
    });

    const first = await materialiseRecurring("u1", "2026-03-15");
    const second = await materialiseRecurring("u1", "2026-03-15");

    expect(first.created).toBe(3);
    expect(second.created).toBe(0);
    expect(await db.transactions.count()).toBe(3);
  });

  it("skips paused and deleted rules", async () => {
    const pausedId = await insertRow("recurring_rules", "u1", {
      category_id: null,
      kind: "expense",
      amount: 100,
      note: "Paused",
      frequency: "monthly",
      day_of_month: 1,
      day_of_week: null,
      start_date: "2026-01-01",
      end_date: null,
      next_run_on: "2026-01-01",
      is_active: false,
    });
    const deletedId = await insertRow("recurring_rules", "u1", {
      category_id: null,
      kind: "expense",
      amount: 100,
      note: "Deleted",
      frequency: "monthly",
      day_of_month: 1,
      day_of_week: null,
      start_date: "2026-01-01",
      end_date: null,
      next_run_on: "2026-01-01",
      is_active: true,
    });
    await db.recurring_rules.update(deletedId, {
      deleted_at: new Date().toISOString(),
    });

    const result = await materialiseRecurring("u1", "2026-06-01");

    expect(result.created).toBe(0);
    expect(await db.transactions.count()).toBe(0);
    expect((await db.recurring_rules.get(pausedId))?.next_run_on).toBe("2026-01-01");
  });

  it("does not touch another user's rules", async () => {
    await insertRow("recurring_rules", "someone-else", {
      category_id: null,
      kind: "expense",
      amount: 999,
      note: "Not mine",
      frequency: "monthly",
      day_of_month: 1,
      day_of_week: null,
      start_date: "2026-01-01",
      end_date: null,
      next_run_on: "2026-01-01",
      is_active: true,
    });

    const result = await materialiseRecurring("u1", "2026-06-01");
    expect(result.created).toBe(0);
  });
});
