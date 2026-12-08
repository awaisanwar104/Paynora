import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createCompany, postJournalEntry } from "@/lib/ledger/service";
import { createInvoice, saveCustomer } from "@/lib/documents/service";
import { buildReport, reportCsv } from "@/lib/reports/build";
import { periods, presetRange, resolveRange } from "@/lib/reports/range";
import { resetDb } from "./reset";

let company: { id: string; currency: string; fiscalYearStartMonth: number };
const acct: Record<string, string> = {};
const d = (s: string) => new Date(s + "T00:00:00Z");

describe("date ranges", () => {
  it("resolves presets against today and the fiscal year", () => {
    const today = d("2026-12-08");
    expect(presetRange("this-month", today, 1)).toEqual({ from: d("2026-12-01"), to: d("2026-12-31") });
    expect(presetRange("last-month", today, 1)).toEqual({ from: d("2026-11-01"), to: d("2026-11-30") });
    expect(presetRange("last-quarter", today, 1)).toEqual({ from: d("2026-07-01"), to: d("2026-09-30") });
    expect(presetRange("this-year", today, 7)).toEqual({ from: d("2026-07-01"), to: d("2027-06-30") });
    expect(presetRange("last-year", d("2026-03-01"), 7)).toEqual({ from: d("2024-07-01"), to: d("2025-06-30") });
    expect(resolveRange({ from: "2026-05-01", to: "2026-02-01" }, today, 1)).toMatchObject({ from: d("2026-02-01"), to: d("2026-05-01") });
  });
  it("splits ranges into months and quarters", () => {
    expect(periods(d("2026-01-15"), d("2026-03-10"), "month").map((p) => p.label)).toEqual(["Jan 2026", "Feb 2026", "Mar 2026"]);
    const q = periods(d("2026-02-01"), d("2026-12-31"), "quarter");
    expect(q.map((p) => p.label)).toEqual(["Q1 2026", "Q2 2026", "Q3 2026", "Q4 2026"]);
    expect(q[0].from).toEqual(d("2026-02-01"));
  });
});

describe("reports from the ledger", () => {
  beforeAll(async () => {
    await resetDb();
    const user = await db.user.create({ data: { email: "r@paynora.test", name: "Ria", passwordHash: "x" } });
    const actor = { userId: user.id, userName: user.name };
    const c = await createCompany(actor, { name: "Report Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" });
    company = { id: c.id, currency: "USD", fiscalYearStartMonth: 1 };
    for (const a of await db.account.findMany({ where: { companyId: c.id } })) acct[a.code] = a.id;
    const post = (date: string, lines: [string, bigint, bigint][]) => postJournalEntry(c.id, actor, { date: d(date), memo: "x", lines: lines.map(([code, debit, credit]) => ({ accountId: acct[code], debit, credit })) });
    await post("2026-01-02", [["1010", 1000000n, 0n], ["3000", 0n, 1000000n]]); // owner puts in 10,000
    await post("2026-02-10", [["1500", 300000n, 0n], ["1010", 0n, 300000n]]); // buys equipment 3,000
    await post("2026-03-05", [["6500", 120000n, 0n], ["1010", 0n, 120000n]]); // rent 1,200
    await post("2026-03-20", [["6600", 5000n, 0n], ["2100", 0n, 5000n]]); // software on card
    const cust = await saveCustomer(c.id, actor, { displayName: "Acme Ltd" });
    await createInvoice(c.id, actor, { customerId: cust.id, date: d("2026-03-25"), lines: [{ description: "Work", quantity: 1000n, unitPrice: 200000n, accountId: acct["4100"] }] });
  });
  afterAll(async () => db.$disconnect());

  it("P&L by month has a column per month plus a total", async () => {
    const r = await buildReport("profit-and-loss", company, { from: "2026-01-01", to: "2026-03-31", columns: "month" });
    expect(r.columns).toEqual(["Jan 2026", "Feb 2026", "Mar 2026", "Total"]);
    expect(r.rows.at(-1)).toMatchObject({ label: "Net income", cells: [0n, 0n, 75000n, 75000n] });
  });

  it("cash flow agrees with the change in cash", async () => {
    const r = await buildReport("cash-flow", company, { from: "2026-01-01", to: "2026-03-31" });
    expect(r.check?.ok).toBe(true);
    const get = (l: string) => r.rows.find((x) => x.label === l)?.cells[0];
    expect(get("Net income")).toBe(75000n);
    expect(get("Increase in Accounts receivable")).toBe(-200000n);
    expect(get("Increase in Credit card")).toBe(5000n);
    expect(get("Net cash from investing activities")).toBe(-300000n);
    expect(get("Net cash from financing activities")).toBe(1000000n);
    expect(get("Net change in cash")).toBe(580000n);
  });

  it("general ledger runs balances from the opening balance", async () => {
    const r = await buildReport("general-ledger", company, { from: "2026-02-01", to: "2026-03-31", account: acct["1010"] });
    expect(r.rows[1]).toMatchObject({ label: "Opening balance", cells: ["2026-02-01", null, null, null, 1000000n] });
    expect(r.rows.at(-1)?.cells).toEqual([null, null, 0n, 420000n, 580000n]);
  });

  it("sales by customer, balance sheet and trial balance", async () => {
    const s = await buildReport("sales-by-customer", company, { from: "2026-01-01", to: "2026-12-31" });
    expect(s.rows[0]).toMatchObject({ label: "Acme Ltd", cells: ["1", 200000n, 0n, 200000n] });
    expect((await buildReport("balance-sheet", company, { asOf: "2026-03-31" })).check?.ok).toBe(true);
    expect((await buildReport("trial-balance", company, { asOf: "2026-03-31" })).check?.ok).toBe(true);
    expect((await buildReport("ar-aging", company, {})).rows.at(-1)?.cells.at(-1)).toBe(200000n);
  });

  it("exports CSV with plain numbers and escaped text", async () => {
    const csv = reportCsv({ title: "T", subtitle: "S", columns: ["Amount"], rows: [{ label: 'Say "hi", ok', cells: [123456n] }] }, "USD");
    expect(csv).toContain('"Say ""hi"", ok",1234.56');
  });
});
