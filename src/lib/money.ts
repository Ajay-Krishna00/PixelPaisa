/**
 * Money formatting and parsing. INR, en-IN grouping (lakh/crore separators).
 *
 * Amounts are stored as `numeric(14,2)` in Postgres and as plain JS numbers
 * in memory. That's a deliberate call: doubles are exact for every value under
 * 2^53 minor units, and the only arithmetic performed is summing and
 * multiplying rupee amounts. Every sum is rounded through round2() before it
 * is displayed or stored, so the classic 0.1 + 0.2 artefact never surfaces.
 */

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactWhole = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/** Round to 2 decimals without float drift: 1.005 -> 1.01, not 1.00. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** `₹1,23,456.00` */
export function formatMoney(n: number): string {
  return inr.format(round2(n));
}

/** `₹1,23,456` — for the big hero numbers, where paise are noise. */
export function formatMoneyShort(n: number): string {
  return `₹${inrCompactWhole.format(Math.round(n))}`;
}

/** `1,23,456.00` — no symbol, for tables where the column header carries it. */
export function formatAmount(n: number): string {
  return inr.format(round2(n)).replace("₹", "").trim();
}

/**
 * Signed display for a transaction: expenses render negative, income positive.
 * The minus sign is part of the meaning here, not a formatting flourish.
 */
export function formatSigned(n: number, kind: "expense" | "income"): string {
  const sign = kind === "expense" ? "-" : "+";
  return `${sign}${formatMoney(Math.abs(n))}`;
}

/**
 * Parse whatever the keypad or a text field produced into a number.
 * Tolerates grouping separators, a leading ₹, and an empty string.
 */
export function parseAmount(input: string): number {
  const cleaned = input.replace(/[^0-9.]/g, "");
  if (!cleaned) return 0;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? round2(n) : 0;
}

/** Percentage of `part` out of `total`, guarding the empty-month divide by 0. */
export function percentOf(part: number, total: number): number {
  if (total <= 0) return 0;
  return (part / total) * 100;
}
