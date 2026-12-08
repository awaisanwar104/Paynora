import { describe, expect, it } from "vitest";
import {
  agingBucket,
  billEntryLines,
  docState,
  documentTotals,
  expenseEntryLines,
  formatQuantity,
  formatRate,
  invoiceEntryLines,
  lineAmount,
  parseQuantity,
  parseRate,
  taxAmount,
  validateApplications,
} from "@/lib/documents/calc";

const sum = (ls: { debit: bigint; credit: bigint }[]) => ls.reduce((s, l) => [s[0] + l.debit, s[1] + l.credit], [0n, 0n]);

describe("quantities, amounts and tax", () => {
  it("parses quantities to thousandths", () => {
    expect(parseQuantity("2")).toBe(2000n);
    expect(parseQuantity("1.5")).toBe(1500n);
    expect(parseQuantity("0.125")).toBe(125n);
    expect(parseQuantity("")).toBeNull();
    expect(() => parseQuantity("1.2345")).toThrow(/3 decimal/);
    expect(() => parseQuantity("-1")).toThrow();
    expect(formatQuantity(1500n)).toBe("1.5");
    expect(formatQuantity(2000n)).toBe("2");
  });

  it("rounds line amounts half up to the cent", () => {
    expect(lineAmount(2000n, 4999n)).toBe(9998n); // 2 × 49.99
    expect(lineAmount(1500n, 3333n)).toBe(5000n); // 1.5 × 33.33 = 49.995 → 50.00
    expect(lineAmount(333n, 100n)).toBe(33n); // 0.333 × 1.00 = 0.333 → 0.33
  });

  it("calculates tax per line in basis points", () => {
    expect(taxAmount(10000n, 825)).toBe(825n); // 8.25% of 100.00
    expect(taxAmount(999n, 825)).toBe(82n); // 0.824175 → 0.82
    expect(taxAmount(1000n, 0)).toBe(0n);
    expect(() => taxAmount(100n, 10001)).toThrow();
    expect(parseRate("8.25")).toBe(825);
    expect(parseRate("20%")).toBe(2000);
    expect(() => parseRate("101")).toThrow();
    expect(formatRate(825)).toBe("8.25%");
    expect(formatRate(2000)).toBe("20%");
  });
});

describe("posting rules", () => {
  it("invoice: debits receivables, credits income per account and tax per tax account, and balances", () => {
    const lines = [
      { accountId: "sales", amount: 10000n, taxAccountId: "tax", taxAmount: 825n },
      { accountId: "sales", amount: 5000n, taxAccountId: "tax", taxAmount: 413n },
      { accountId: "services", amount: 2000n, taxAmount: 0n },
    ];
    const t = documentTotals(lines);
    expect(t).toEqual({ subtotal: 17000n, taxTotal: 1238n, total: 18238n });
    const je = invoiceEntryLines("ar", lines, "Invoice INV-1");
    expect(je.find((l) => l.accountId === "ar")?.debit).toBe(18238n);
    expect(je.find((l) => l.accountId === "sales")?.credit).toBe(15000n);
    expect(je.find((l) => l.accountId === "services")?.credit).toBe(2000n);
    expect(je.find((l) => l.accountId === "tax")?.credit).toBe(1238n);
    const [d, c] = sum(je);
    expect(d).toBe(c);
  });

  it("rejects a zero invoice and tax without a tax account", () => {
    expect(() => invoiceEntryLines("ar", [{ accountId: "s", amount: 0n, taxAmount: 0n }], "x")).toThrow(/above zero/);
    expect(() => invoiceEntryLines("ar", [{ accountId: "s", amount: 100n, taxAmount: 8n }], "x")).toThrow(/tax account/);
  });

  it("bill and expense: debit categories, credit payables or the bank, and balance", () => {
    const lines = [
      { accountId: "rent", amount: 150000n },
      { accountId: "rent", amount: 5000n },
      { accountId: "supplies", amount: 2599n },
    ];
    const bill = billEntryLines("ap", lines, "Bill");
    expect(bill.find((l) => l.accountId === "rent")?.debit).toBe(155000n);
    expect(bill.find((l) => l.accountId === "ap")?.credit).toBe(157599n);
    expect(sum(bill)[0]).toBe(sum(bill)[1]);
    const exp = expenseEntryLines("bank", lines, "Expense");
    expect(exp.find((l) => l.accountId === "bank")?.credit).toBe(157599n);
    expect(sum(exp)[0]).toBe(sum(exp)[1]);
  });
});

describe("applying payments", () => {
  const open = new Map([
    ["a", { id: "a", label: "Invoice A", total: 10000n, amountPaid: 0n }],
    ["b", { id: "b", label: "Invoice B", total: 5000n, amountPaid: 2000n }],
  ]);

  it("accepts a split that adds up to the payment", () => {
    expect(validateApplications(13000n, [{ docId: "a", amount: 10000n }, { docId: "b", amount: 3000n }, { docId: "x", amount: 0n }], open)).toHaveLength(2);
  });

  it("refuses over-payment, mismatched totals, duplicates and unknown documents", () => {
    expect(() => validateApplications(4000n, [{ docId: "b", amount: 4000n }], open)).toThrow(/only 30.00 is still owed/);
    expect(() => validateApplications(9000n, [{ docId: "a", amount: 8000n }], open)).toThrow(/must add up/);
    expect(() => validateApplications(2000n, [{ docId: "a", amount: 1000n }, { docId: "a", amount: 1000n }], open)).toThrow(/twice/);
    expect(() => validateApplications(100n, [{ docId: "zzz", amount: 100n }], open)).toThrow(/isn't open/);
    expect(() => validateApplications(0n, [], open)).toThrow(/above zero/);
  });
});

describe("status and aging", () => {
  const today = new Date("2026-12-08");
  it("works out invoice state", () => {
    const base = { status: "POSTED", total: 1000n, amountPaid: 0n, dueDate: new Date("2026-12-31") };
    expect(docState(base, today)).toBe("OPEN");
    expect(docState({ ...base, amountPaid: 400n }, today)).toBe("PARTIAL");
    expect(docState({ ...base, amountPaid: 1000n }, today)).toBe("PAID");
    expect(docState({ ...base, dueDate: new Date("2026-12-01") }, today)).toBe("OVERDUE");
    expect(docState({ ...base, status: "VOID" }, today)).toBe("VOID");
  });
  it("puts unpaid amounts in aging buckets", () => {
    expect(agingBucket(new Date("2026-12-08"), today)).toBe(0);
    expect(agingBucket(new Date("2026-12-01"), today)).toBe(1);
    expect(agingBucket(new Date("2026-10-20"), today)).toBe(2);
    expect(agingBucket(new Date("2026-09-15"), today)).toBe(3);
    expect(agingBucket(new Date("2026-01-01"), today)).toBe(4);
  });
});
