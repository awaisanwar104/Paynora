import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount } from "@/lib/money";

describe("money", () => {
  it("parses typed amounts into minor units", () => {
    expect(parseAmount("1,240.50")).toBe(124050n);
    expect(parseAmount("1240.5")).toBe(124050n);
    expect(parseAmount(" 12 ")).toBe(1200n);
    expect(parseAmount("0.01")).toBe(1n);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("-3.10")).toBe(-310n);
    expect(parseAmount("500", "JPY")).toBe(500n);
  });
  it("rejects bad input", () => {
    expect(() => parseAmount("12.345")).toThrow(/decimal/);
    expect(() => parseAmount("abc")).toThrow(/valid/);
    expect(() => parseAmount("1.5", "JPY")).toThrow();
  });
  it("formats minor units without floating-point error", () => {
    expect(formatAmount(124050n)).toBe("1,240.50");
    expect(formatAmount(-5n)).toBe("-0.05");
    expect(formatAmount(123456789012345n, "USD", { symbol: true })).toBe("$1,234,567,890,123.45");
    expect(formatAmount(5200000n, "PKR", { symbol: true })).toBe("PKR 52,000.00");
  });
});
