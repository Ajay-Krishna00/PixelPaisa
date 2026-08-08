import { describe, expect, it } from "vitest";
import {
  clampToMonthDay,
  completedMonthsBetween,
  fromISODate,
  monthBounds,
  monthKey,
  monthsBetween,
  recentMonthKeys,
  shiftMonth,
  toISODate,
  yearsBetween,
} from "./dates";

describe("local-day handling", () => {
  it("round-trips an ISO date without shifting timezone", () => {
    // The classic off-by-one: `new Date("2026-08-08")` parses as UTC midnight,
    // which renders as 07 Aug anywhere west of Greenwich. parseISO keeps it local.
    expect(toISODate(fromISODate("2026-08-08"))).toBe("2026-08-08");
  });

  it("derives the month key from a local date", () => {
    expect(monthKey("2026-08-31")).toBe("2026-08");
    expect(monthKey("2026-01-01")).toBe("2026-01");
  });
});

describe("monthBounds", () => {
  it("covers the whole month inclusively", () => {
    expect(monthBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthBounds("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("shiftMonth", () => {
  it("crosses year boundaries in both directions", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});

describe("clampToMonthDay", () => {
  it("never rolls into the next month", () => {
    expect(toISODate(clampToMonthDay(fromISODate("2026-02-10"), 31))).toBe("2026-02-28");
    expect(toISODate(clampToMonthDay(fromISODate("2026-04-10"), 31))).toBe("2026-04-30");
    expect(toISODate(clampToMonthDay(fromISODate("2026-05-10"), 31))).toBe("2026-05-31");
  });
});

describe("monthsBetween", () => {
  it("counts calendar months, not 30-day blocks", () => {
    expect(monthsBetween("2026-01-01", "2026-04-01")).toBe(3);
    expect(monthsBetween("2026-01-31", "2026-02-01")).toBe(1);
    expect(monthsBetween("2026-04-01", "2026-01-01")).toBe(-3);
  });
});

describe("completedMonthsBetween", () => {
  it("only counts a month once its anniversary is reached", () => {
    expect(completedMonthsBetween("2026-01-31", "2026-02-01")).toBe(0);
    expect(completedMonthsBetween("2026-01-31", "2026-02-28")).toBe(1);
    expect(completedMonthsBetween("2026-01-15", "2026-02-14")).toBe(0);
    expect(completedMonthsBetween("2026-01-15", "2026-02-15")).toBe(1);
  });

  it("is symmetric under negation", () => {
    expect(completedMonthsBetween("2026-04-01", "2026-01-01")).toBe(-3);
  });
});

describe("yearsBetween", () => {
  it("makes whole-year tenures exact", () => {
    // The bug this pins: days / 365.2425 gives 0.99934 here, which makes a
    // 1-year quarterly FD compound 3.997 times and mature ~5 rupees light.
    expect(yearsBetween("2026-01-01", "2027-01-01")).toBe(1);
    expect(yearsBetween("2026-01-01", "2028-01-01")).toBe(2);
    // Across a leap year, where a day-based measure drifts the other way.
    expect(yearsBetween("2027-06-15", "2028-06-15")).toBe(1);
  });

  it("makes whole-month tenures exact", () => {
    expect(yearsBetween("2026-01-01", "2026-07-01")).toBeCloseTo(0.5, 12);
    expect(yearsBetween("2026-01-01", "2026-04-01")).toBeCloseTo(0.25, 12);
  });

  it("interpolates within a partial month", () => {
    // 2026-01-16 is 15 days into a 31-day month.
    expect(yearsBetween("2026-01-01", "2026-01-16")).toBeCloseTo(15 / 31 / 12, 10);
  });

  it("is symmetric under negation", () => {
    expect(yearsBetween("2027-01-01", "2026-01-01")).toBe(-1);
  });
});

describe("recentMonthKeys", () => {
  it("returns the window oldest-first and ends at the given month", () => {
    expect(recentMonthKeys("2026-03", 4)).toEqual([
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
  });
});
