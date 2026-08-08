import { describe, expect, it } from "vitest";
import { formatMoney, parseAmount, percentOf, round2 } from "./money";
import { allocateCells } from "@/components/PixelChart";

describe("round2", () => {
  it("kills float drift on sums", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
  });

  it("survives a long chain of additions", () => {
    let total = 0;
    for (let i = 0; i < 1000; i++) total = round2(total + 0.1);
    expect(total).toBe(100);
  });
});

describe("parseAmount", () => {
  it("strips grouping, symbols and stray text", () => {
    expect(parseAmount("₹1,23,456.78")).toBe(123456.78);
    expect(parseAmount("1200")).toBe(1200);
  });

  it("returns 0 rather than NaN for junk", () => {
    expect(parseAmount("")).toBe(0);
    expect(parseAmount("abc")).toBe(0);
    expect(parseAmount(".")).toBe(0);
  });
});

describe("formatMoney", () => {
  it("uses Indian digit grouping", () => {
    // en-IN groups as lakh/crore: 12,34,567 not 1,234,567.
    expect(formatMoney(1234567)).toContain("12,34,567");
  });
});

describe("percentOf", () => {
  it("does not divide by zero in an empty month", () => {
    expect(percentOf(100, 0)).toBe(0);
  });
});

describe("allocateCells", () => {
  it("always sums to the requested total", () => {
    for (const weights of [
      [1, 1, 1],
      [5, 3, 2],
      [100, 1],
      [7, 7, 7, 7, 7],
      [1, 2, 3, 4, 5, 6, 7],
    ]) {
      for (const total of [10, 24, 7]) {
        const alloc = allocateCells(weights, total);
        expect(alloc.reduce((a, b) => a + b, 0)).toBe(total);
      }
    }
  });

  it("hands the leftover cell to the largest remainder", () => {
    // Naive rounding gives 3+3+3 = 9 and loses a cell. Largest-remainder gives 10.
    const alloc = allocateCells([1, 1, 1], 10);
    expect(alloc.reduce((a, b) => a + b, 0)).toBe(10);
    expect(alloc.sort((a, b) => b - a)).toEqual([4, 3, 3]);
  });

  it("never draws a segment for a category with zero spend", () => {
    const alloc = allocateCells([10, 0, 5], 8);
    expect(alloc[1]).toBe(0);
    expect(alloc.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("returns all zeroes for degenerate input", () => {
    expect(allocateCells([0, 0], 10)).toEqual([0, 0]);
    expect(allocateCells([1, 2], 0)).toEqual([0, 0]);
  });
});
