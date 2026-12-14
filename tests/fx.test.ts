import { describe, expect, it } from "vitest";
import { exchangeLine, formatFxRate, FX_SCALE, homeRelief, parseFxRate, toHome } from "@/lib/fx";
import { averageCost, costOut, isLow, valueAtAverage } from "@/lib/inventory/calc";

describe("exchange rates", () => {
  it("parses and formats rates without floating point", () => {
    expect(parseFxRate("1.0825")).toBe(108_250_000n);
    expect(parseFxRate("280")).toBe(28_000_000_000n);
    expect(formatFxRate(108_250_000n)).toBe("1.0825");
    expect(formatFxRate(FX_SCALE)).toBe("1");
    expect(() => parseFxRate("0")).toThrow(/above zero/);
    expect(() => parseFxRate("1.123456789")).toThrow();
    expect(() => parseFxRate("abc")).toThrow();
  });

  it("converts between currencies with different decimals", () => {
    expect(toHome(10_000n, parseFxRate("1.1"), "EUR", "USD")).toBe(11_000n); // €100.00 → $110.00
    expect(toHome(10_000n, parseFxRate("150.25"), "USD", "JPY")).toBe(15_025n); // $100.00 → ¥15,025
    expect(toHome(1_000n, parseFxRate("0.0067"), "JPY", "USD")).toBe(670n); // ¥1,000 → $6.70
    expect(toHome(12_345n, parseFxRate("9"), "USD", "USD")).toBe(12_345n); // same currency ignores the rate
    expect(toHome(1n, parseFxRate("1.5"), "EUR", "USD")).toBe(2n); // half rounds away from zero
  });

  it("clears exactly what's left on the last part-payment", () => {
    const doc = { total: 10_000n, paid: 0n, homeTotal: 11_001n, homePaid: 0n, fxRate: parseFxRate("1.1001"), currency: "EUR" };
    const first = homeRelief(doc, 3_333n, "USD");
    expect(first).toBe(3_667n);
    const second = homeRelief({ ...doc, paid: 3_333n, homePaid: first }, 6_667n, "USD");
    expect(first + second).toBe(11_001n);
  });

  it("books gains and losses on the right side", () => {
    expect(exchangeLine("fx", 0n, "in", "x")).toBeNull();
    expect(exchangeLine("fx", 50n, "in", "x")).toMatchObject({ debit: 0n, credit: 50n }); // got more: gain
    expect(exchangeLine("fx", -50n, "in", "x")).toMatchObject({ debit: 50n, credit: 0n });
    expect(exchangeLine("fx", 50n, "out", "x")).toMatchObject({ debit: 50n, credit: 0n }); // paid more: loss
    expect(exchangeLine("fx", -50n, "out", "x")).toMatchObject({ debit: 0n, credit: 50n });
  });
});

describe("average cost", () => {
  const stock = { qtyOnHand: 3000n, stockValue: 1000n }; // 3 units worth $10.00
  it("takes cost out at the average and all of it on the last unit", () => {
    expect(costOut(stock, 1000n)).toBe(333n);
    expect(costOut(stock, 3000n)).toBe(1000n);
    expect(() => costOut(stock, 4000n, "Widget")).toThrow(/Only 3 of Widget in stock/);
    expect(() => costOut(stock, 0n)).toThrow();
  });
  it("values returns and flags low stock", () => {
    expect(averageCost(stock)).toBe(333n);
    expect(averageCost({ qtyOnHand: 0n, stockValue: 0n })).toBeNull();
    expect(valueAtAverage({ qtyOnHand: 0n, stockValue: 0n }, 2000n, 450n)).toBe(900n);
    expect(valueAtAverage(stock, 1500n, null)).toBe(500n);
    expect(isLow({ qtyOnHand: 2000n, reorderPoint: 2000n })).toBe(true);
    expect(isLow({ qtyOnHand: 2001n, reorderPoint: 2000n })).toBe(false);
    expect(isLow({ qtyOnHand: 0n, reorderPoint: null })).toBe(false);
  });
});
