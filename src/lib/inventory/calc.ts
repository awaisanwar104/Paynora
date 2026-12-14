// Stock maths: moving average cost. Pure, unit-tested in tests/inventory.test.ts.
// Quantities are thousandths of a unit; values are minor units of the company's currency.
import { LedgerError } from "../ledger/validate";
import { formatQuantity } from "../documents/calc";

export interface Stock {
  qtyOnHand: bigint;
  stockValue: bigint;
}

function divRound(n: bigint, d: bigint): bigint {
  return (n * 2n + d) / (2n * d);
}

/** Cost of taking `qty` out of stock at the current average. Taking everything takes all the value. */
export function costOut(stock: Stock, qty: bigint, name = "this item"): bigint {
  if (qty <= 0n) throw new LedgerError("Quantities must be above zero.");
  if (qty > stock.qtyOnHand) {
    throw new LedgerError(`Only ${formatQuantity(stock.qtyOnHand)} of ${name} in stock.`);
  }
  if (qty === stock.qtyOnHand) return stock.stockValue;
  return divRound(stock.stockValue * qty, stock.qtyOnHand);
}

/** Average cost per whole unit, in minor units (rounded). */
export function averageCost(stock: Stock): bigint | null {
  if (stock.qtyOnHand <= 0n) return null;
  return divRound(stock.stockValue * 1000n, stock.qtyOnHand);
}

/** Value of `qty` at the current average, or at a fallback unit cost when nothing is on hand. */
export function valueAtAverage(stock: Stock, qty: bigint, fallbackUnitCost: bigint | null): bigint {
  if (stock.qtyOnHand > 0n) return divRound(stock.stockValue * qty, stock.qtyOnHand);
  return fallbackUnitCost != null ? divRound(fallbackUnitCost * qty, 1000n) : 0n;
}

export function isLow(item: { qtyOnHand: bigint; reorderPoint: bigint | null }): boolean {
  return item.reorderPoint != null && item.qtyOnHand <= item.reorderPoint;
}
