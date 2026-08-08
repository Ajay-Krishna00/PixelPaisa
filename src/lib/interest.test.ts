import { describe, expect, it } from "vitest";
import {
  accountSummary,
  compoundLumpSum,
  maturityValue,
  recurringDepositValue,
} from "./interest";
import type { SavingsAccount } from "@/data/types";

/**
 * These are the numbers a user would check against their bank's own calculator,
 * so they are asserted against the standard formulas rather than against
 * whatever the implementation happens to produce.
 */

function account(over: Partial<SavingsAccount>): SavingsAccount {
  return {
    id: "a",
    user_id: "u",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    deleted_at: null,
    name: "Test",
    type: "fd",
    institution: null,
    principal: 0,
    monthly_contribution: 0,
    interest_rate: 0,
    compounding: "quarterly",
    start_date: "2026-01-01",
    maturity_date: null,
    target_amount: null,
    is_active: true,
    ...over,
  };
}

describe("compoundLumpSum (fixed deposits)", () => {
  it("matches A = P(1 + r/n)^(nt) for a 2-year quarterly FD", () => {
    // 100000 x (1 + 0.07/4)^8 = 100000 x 1.0175^8 = 114888.18
    expect(compoundLumpSum(100000, 7, "quarterly", 2)).toBe(114888.18);
  });

  it("compounds more often for the same nominal rate", () => {
    const yearly = compoundLumpSum(100000, 7, "yearly", 5);
    const quarterly = compoundLumpSum(100000, 7, "quarterly", 5);
    const monthly = compoundLumpSum(100000, 7, "monthly", 5);
    expect(quarterly).toBeGreaterThan(yearly);
    expect(monthly).toBeGreaterThan(quarterly);
  });

  it("returns the principal at zero rate or zero tenure", () => {
    expect(compoundLumpSum(50000, 0, "quarterly", 3)).toBe(50000);
    expect(compoundLumpSum(50000, 7, "quarterly", 0)).toBe(50000);
  });

  it("does not invent money from nothing", () => {
    expect(compoundLumpSum(0, 12, "monthly", 10)).toBe(0);
  });
});

describe("recurringDepositValue (RD / SIP)", () => {
  it("matches a bank RD: 5000/month, 7% quarterly, 12 months", () => {
    // Each instalment compounds for its own remaining tenure:
    //   5000 x sum(j=1..12) (1.0175)^(j/3) = 62310.65
    // Interest of ~2310, which is what SBI's RD calculator returns.
    const value = recurringDepositValue(5000, 7, "quarterly", 12);
    expect(value).toBeCloseTo(62310.65, 1);
    expect(value - 60000).toBeCloseTo(2310.65, 1);
  });

  it("reduces exactly to the textbook SIP formula when compounding monthly", () => {
    // A = P((1+i)^m - 1)/i x (1+i), i = r/12
    const P = 10000;
    const annual = 12;
    const months = 36;
    const i = annual / 100 / 12;
    const expected = P * ((Math.pow(1 + i, months) - 1) / i) * (1 + i);

    expect(recurringDepositValue(P, annual, "monthly", months)).toBeCloseTo(
      expected,
      2,
    );
  });

  it("is exactly the sum of instalments at zero interest", () => {
    // The geometric-series closed form divides by (q - 1), which is zero here.
    expect(recurringDepositValue(2500, 0, "quarterly", 24)).toBe(60000);
  });

  it("always returns at least what was paid in", () => {
    for (const months of [1, 6, 12, 60, 120]) {
      const paid = 1000 * months;
      expect(recurringDepositValue(1000, 6.5, "quarterly", months)).toBeGreaterThanOrEqual(
        paid,
      );
    }
  });

  it("handles the degenerate inputs", () => {
    expect(recurringDepositValue(0, 7, "quarterly", 12)).toBe(0);
    expect(recurringDepositValue(5000, 7, "quarterly", 0)).toBe(0);
  });
});

describe("maturityValue", () => {
  it("is null when there is no maturity date", () => {
    expect(maturityValue(account({ type: "fd", principal: 10000 }))).toBeNull();
  });

  it("uses the target for goals rather than projecting interest", () => {
    const goal = account({
      type: "goal",
      target_amount: 50000,
      maturity_date: "2027-01-01",
    });
    expect(maturityValue(goal)).toBe(50000);
  });

  it("prices a 1-year FD from start to maturity", () => {
    const fd = account({
      type: "fd",
      principal: 100000,
      interest_rate: 7,
      compounding: "quarterly",
      start_date: "2026-01-01",
      maturity_date: "2027-01-01",
    });
    // One year of quarterly compounding: 100000 x 1.0175^4 = 107185.90
    expect(maturityValue(fd)).toBeCloseTo(107185.9, 0);
  });
});

describe("accountSummary", () => {
  it("reports goal progress from logged contributions, not from a schedule", () => {
    const goal = account({
      type: "goal",
      principal: 5000,
      target_amount: 20000,
      maturity_date: "2027-01-01",
    });
    const summary = accountSummary(goal, 5000, "2026-06-01");

    expect(summary.current).toBe(10000);
    expect(summary.invested).toBe(10000);
    expect(summary.gain).toBe(0);
    expect(summary.progressPct).toBe(50);
  });

  it("caps goal progress at 100% when overfunded", () => {
    const goal = account({ type: "goal", principal: 0, target_amount: 1000 });
    expect(accountSummary(goal, 5000).progressPct).toBe(100);
  });

  it("measures FD progress by elapsed tenure and flags maturity", () => {
    const fd = account({
      type: "fd",
      principal: 100000,
      interest_rate: 7,
      start_date: "2026-01-01",
      maturity_date: "2028-01-01",
    });

    const halfway = accountSummary(fd, 0, "2027-01-01");
    expect(halfway.progressPct).toBeCloseTo(50, 0);
    expect(halfway.isMatured).toBe(false);
    expect(halfway.gain).toBeGreaterThan(0);

    const done = accountSummary(fd, 0, "2028-01-01");
    expect(done.progressPct).toBe(100);
    expect(done.isMatured).toBe(true);
    expect(done.daysToMaturity).toBe(0);
  });

  it("never reports a negative day count for a matured account", () => {
    const fd = account({
      type: "fd",
      principal: 1000,
      start_date: "2020-01-01",
      maturity_date: "2021-01-01",
    });
    expect(accountSummary(fd, 0, "2026-08-08").daysToMaturity).toBe(0);
  });
});
