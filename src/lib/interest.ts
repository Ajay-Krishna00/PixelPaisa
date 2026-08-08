import type { Compounding, SavingsAccount } from "@/data/types";
import { round2 } from "./money";
import { completedMonthsBetween, daysBetween, today, yearsBetween } from "./dates";

/**
 * Savings maturity math for the Indian instruments this app tracks.
 *
 * Everything here is deliberately falsifiable — the numbers are checked against
 * standard bank formulas in interest.test.ts. Nothing is a hand-wave.
 */

/** Compounding periods per year. */
export const PERIODS_PER_YEAR: Record<Compounding, number> = {
  monthly: 12,
  quarterly: 4,
  half_yearly: 2,
  yearly: 1,
};

/**
 * Fixed deposit / any lump sum.
 *
 *   A = P (1 + r/n)^(n t)
 *
 * P principal, r annual nominal rate as a decimal, n periods per year,
 * t years (fractional is fine — banks pay simple interest on stubs shorter
 * than one compounding period, so a fractional exponent slightly overstates
 * very short tenures; the error is under a rupee on realistic amounts and it
 * keeps the curve smooth for the progress meter).
 */
export function compoundLumpSum(
  principal: number,
  annualRatePct: number,
  compounding: Compounding,
  years: number,
): number {
  if (principal <= 0 || years <= 0) return round2(Math.max(principal, 0));
  const n = PERIODS_PER_YEAR[compounding];
  const r = annualRatePct / 100;
  return round2(principal * Math.pow(1 + r / n, n * years));
}

/**
 * Recurring deposit / SIP: a fixed instalment paid every month, where each
 * instalment compounds only for the time it is actually on deposit.
 *
 *   A = P · Σ(k=0..m-1) (1 + r/n)^(n · (m - k)/12)
 *
 * i.e. the first instalment earns for m months, the last for one month.
 * This is how Indian banks compute RD maturity (quarterly compounding), and
 * with `compounding: "monthly"` it reduces exactly to the textbook SIP
 * formula  A = P · ((1+i)^m − 1)/i · (1+i)  where i = r/12.
 *
 * Closed form used below (geometric series, so it stays O(1) for long tenures):
 *   let q = (1 + r/n)^(n/12)          -- growth over one month
 *   A = P · q · (q^m − 1) / (q − 1)
 */
export function recurringDepositValue(
  monthlyAmount: number,
  annualRatePct: number,
  compounding: Compounding,
  months: number,
): number {
  if (monthlyAmount <= 0 || months <= 0) return 0;

  const n = PERIODS_PER_YEAR[compounding];
  const r = annualRatePct / 100;

  // Zero-rate accounts are a real case (a plain savings pot), and the
  // geometric-series form divides by zero there.
  if (r === 0) return round2(monthlyAmount * months);

  const q = Math.pow(1 + r / n, n / 12);
  return round2((monthlyAmount * q * (Math.pow(q, months) - 1)) / (q - 1));
}

/**
 * Value of a savings account today: what it would be worth if closed now.
 * Used for the "current value" figure and the progress meters.
 */
export function currentValue(acc: SavingsAccount, asOf = today()): number {
  const elapsedYears = Math.max(0, yearsBetween(acc.start_date, asOf));
  const elapsedMonths = Math.max(0, completedMonthsBetween(acc.start_date, asOf));

  switch (acc.type) {
    case "fd":
      return compoundLumpSum(
        acc.principal,
        acc.interest_rate,
        acc.compounding,
        elapsedYears,
      );

    case "rd":
    case "sip":
      // An opening balance is unusual on an RD but allowed; both legs accrue.
      return round2(
        recurringDepositValue(
          acc.monthly_contribution,
          acc.interest_rate,
          acc.compounding,
          elapsedMonths,
        ) +
          compoundLumpSum(
            acc.principal,
            acc.interest_rate,
            acc.compounding,
            elapsedYears,
          ),
      );

    case "goal":
    case "savings":
      // No modelled interest — worth exactly what has been put in. The caller
      // adds logged contributions on top; see accountSummary().
      return round2(acc.principal);
  }
}

/**
 * Value at maturity. Null when the account has no maturity date (goals and
 * open-ended savings pots), because projecting one would be inventing a number.
 */
export function maturityValue(acc: SavingsAccount): number | null {
  if (!acc.maturity_date) return null;

  const termYears = Math.max(0, yearsBetween(acc.start_date, acc.maturity_date));
  const termMonths = Math.max(
    0,
    completedMonthsBetween(acc.start_date, acc.maturity_date),
  );

  switch (acc.type) {
    case "fd":
      return compoundLumpSum(
        acc.principal,
        acc.interest_rate,
        acc.compounding,
        termYears,
      );

    case "rd":
    case "sip":
      return round2(
        recurringDepositValue(
          acc.monthly_contribution,
          acc.interest_rate,
          acc.compounding,
          termMonths,
        ) +
          compoundLumpSum(
            acc.principal,
            acc.interest_rate,
            acc.compounding,
            termYears,
          ),
      );

    case "goal":
    case "savings":
      return acc.target_amount ?? null;
  }
}

/** Total actually paid in so far, ignoring interest. */
export function investedSoFar(acc: SavingsAccount, contributed = 0, asOf = today()): number {
  const elapsedMonths = Math.max(0, completedMonthsBetween(acc.start_date, asOf));
  switch (acc.type) {
    case "fd":
      return round2(acc.principal);
    case "rd":
    case "sip":
      return round2(acc.principal + acc.monthly_contribution * elapsedMonths);
    case "goal":
    case "savings":
      return round2(acc.principal + contributed);
  }
}

export interface AccountSummary {
  /** Cash put in so far. */
  invested: number;
  /** Worth today, interest included. */
  current: number;
  /** Worth at maturity, or null if open-ended. */
  maturity: number | null;
  /** current − invested. Negative is impossible here (no market risk modelled). */
  gain: number;
  /** 0..100. Time-elapsed for FD/RD/SIP; amount-saved for goals. */
  progressPct: number;
  /** Days until maturity; null when open-ended, 0 once matured. */
  daysToMaturity: number | null;
  isMatured: boolean;
}

/**
 * One call that produces everything a savings card needs.
 *
 * `contributed` is the sum of logged savings_contributions rows for this
 * account — real deposits, as opposed to the schedule the account declares.
 * Goals and plain savings pots are driven entirely by it; FD/RD/SIP use the
 * modelled schedule and treat contributions as informational.
 */
export function accountSummary(
  acc: SavingsAccount,
  contributed = 0,
  asOf = today(),
): AccountSummary {
  const isGoalLike = acc.type === "goal" || acc.type === "savings";

  const invested = investedSoFar(acc, contributed, asOf);
  const current = isGoalLike
    ? round2(acc.principal + contributed)
    : currentValue(acc, asOf);
  const maturity = maturityValue(acc);

  let progressPct: number;
  if (isGoalLike) {
    const target = acc.target_amount ?? 0;
    progressPct = target > 0 ? Math.min(100, (current / target) * 100) : 0;
  } else if (acc.maturity_date) {
    const total = Math.max(1, completedMonthsBetween(acc.start_date, acc.maturity_date));
    const done = Math.max(0, completedMonthsBetween(acc.start_date, asOf));
    progressPct = Math.min(100, (done / total) * 100);
  } else {
    progressPct = 0;
  }

  // Real elapsed days, not a year-fraction converted back — the countdown on a
  // savings card has to agree with a calendar.
  const daysToMaturity = acc.maturity_date
    ? Math.max(0, daysBetween(asOf, acc.maturity_date))
    : null;

  return {
    invested,
    current,
    maturity,
    gain: round2(current - invested),
    progressPct,
    daysToMaturity,
    isMatured: acc.maturity_date ? acc.maturity_date <= asOf : false,
  };
}
