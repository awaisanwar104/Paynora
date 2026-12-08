import { describe, expect, it } from "vitest";
import { LedgerError, naturalBalance, validateEntry } from "@/lib/ledger/validate";

const accounts = new Map([
  ["cash", { id: "cash", isActive: true }],
  ["sales", { id: "sales", isActive: true }],
  ["old", { id: "old", isActive: false }],
]);
const d = new Date("2026-06-15");

describe("validateEntry", () => {
  it("accepts a balanced entry", () => {
    expect(() =>
      validateEntry(
        { date: d, lines: [{ accountId: "cash", debit: 1000n, credit: 0n }, { accountId: "sales", debit: 0n, credit: 1000n }] },
        { accounts },
      ),
    ).not.toThrow();
  });
  it("rejects unbalanced entries with the difference", () => {
    expect(() =>
      validateEntry(
        { date: d, lines: [{ accountId: "cash", debit: 1000n, credit: 0n }, { accountId: "sales", debit: 0n, credit: 990n }] },
        { accounts },
      ),
    ).toThrow(/off by 0.10/);
  });
  it("needs two lines with amounts", () => {
    expect(() =>
      validateEntry({ date: d, lines: [{ accountId: "cash", debit: 0n, credit: 0n }, { accountId: "sales", debit: 0n, credit: 0n }] }, { accounts }),
    ).toThrow(LedgerError);
  });
  it("rejects a line with both debit and credit", () => {
    expect(() =>
      validateEntry(
        { date: d, lines: [{ accountId: "cash", debit: 5n, credit: 5n }, { accountId: "sales", debit: 0n, credit: 0n }, { accountId: "sales", debit: 0n, credit: 0n }] },
        { accounts },
      ),
    ).toThrow();
  });
  it("rejects inactive and unknown accounts", () => {
    const lines = (a: string) => [{ accountId: a, debit: 1n, credit: 0n }, { accountId: "sales", debit: 0n, credit: 1n }];
    expect(() => validateEntry({ date: d, lines: lines("old") }, { accounts })).toThrow(/inactive/);
    expect(() => validateEntry({ date: d, lines: lines("nope") }, { accounts })).toThrow(/doesn't exist/);
  });
  it("respects the lock date (inclusive)", () => {
    const lines = [{ accountId: "cash", debit: 1n, credit: 0n }, { accountId: "sales", debit: 0n, credit: 1n }];
    expect(() => validateEntry({ date: new Date("2026-03-31"), lines }, { accounts, lockDate: new Date("2026-03-31") })).toThrow(/lock date/);
    expect(() => validateEntry({ date: new Date("2026-04-01"), lines }, { accounts, lockDate: new Date("2026-03-31") })).not.toThrow();
  });
});

describe("naturalBalance", () => {
  it("uses debit-normal for assets/expenses and credit-normal otherwise", () => {
    expect(naturalBalance("ASSET", 100n, 30n)).toBe(70n);
    expect(naturalBalance("EXPENSE", 100n, 0n)).toBe(100n);
    expect(naturalBalance("INCOME", 0n, 100n)).toBe(100n);
    expect(naturalBalance("LIABILITY", 20n, 100n)).toBe(80n);
  });
});
