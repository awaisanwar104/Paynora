import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, reverseJournalEntry, trialBalance } from "@/lib/ledger/service";
import { computeStub, grossPay, nextPeriod, payRunEntryLines, sumStubs } from "@/lib/payroll/calc";
import {
  payPayrollLiabilities,
  payrollOwed,
  payrollSummary,
  previewPayRun,
  runPayroll,
  saveEmployee,
  savePayrollItem,
  savePayrollSettings,
  voidPayRun,
} from "@/lib/payroll/service";
import { resetDb } from "./reset";

describe("payroll maths", () => {
  it("spreads a salary evenly and pays hourly staff for their hours", () => {
    expect(grossPay("SALARY", 5_200_000n, "WEEKLY", null)).toBe(100_000n); // 52,000.00 / 52
    expect(grossPay("SALARY", 6_000_000n, "MONTHLY", null)).toBe(500_000n);
    expect(grossPay("SALARY", 1_000_000n, "BIWEEKLY", null)).toBe(38_462n); // 10,000 / 26 = 384.615… → 384.62
    expect(grossPay("HOURLY", 2_550n, "WEEKLY", 37_500n)).toBe(95_625n); // 37.5 h × 25.50
    expect(() => grossPay("HOURLY", 2_550n, "WEEKLY", null)).toThrow(/hours/);
  });

  it("works out taxes and deductions, and stops at a yearly wage cap", () => {
    const items = [
      { name: "Income tax", kind: "EMPLOYEE_TAX" as const, rateBps: 1000, annualWageCap: null },
      { name: "Pension", kind: "DEDUCTION" as const, rateBps: 500, annualWageCap: null },
      { name: "Social tax (employee)", kind: "EMPLOYEE_TAX" as const, rateBps: 620, annualWageCap: 1_000_000n },
      { name: "Social tax (employer)", kind: "EMPLOYER_TAX" as const, rateBps: 620, annualWageCap: 1_000_000n },
    ];
    const s = computeStub(200_000n, items, 900_000n); // only 1,000.00 of this 2,000.00 is under the cap
    expect(s.items.map((i) => i.amount)).toEqual([20_000n, 10_000n, 6_200n, 6_200n]);
    expect(s.items[2].base).toBe(100_000n);
    expect(s).toMatchObject({ employeeTaxes: 26_200n, deductions: 10_000n, employerTaxes: 6_200n, net: 163_800n });
    expect(computeStub(200_000n, items, 1_200_000n).employeeTaxes).toBe(20_000n); // over the cap already
    expect(() => computeStub(100n, [{ name: "x", kind: "DEDUCTION", rateBps: 10000, annualWageCap: null }, { name: "y", kind: "EMPLOYEE_TAX", rateBps: 100, annualWageCap: null }], 0n)).toThrow(/more than gross/);
  });

  it("posts a balanced entry: wages and employer tax against liabilities and the bank", () => {
    const t = sumStubs([{ gross: 200_000n, employeeTaxes: 26_200n, deductions: 10_000n, employerTaxes: 6_200n, net: 163_800n }]);
    const lines = payRunEntryLines({ wages: "W", employerTax: "T", liability: "L", payFrom: "B" }, t, "x");
    const dr = lines.reduce((s, l) => s + l.debit, 0n), cr = lines.reduce((s, l) => s + l.credit, 0n);
    expect(dr).toBe(cr);
    expect(lines.find((l) => l.accountId === "L")!.credit).toBe(42_400n);
    expect(lines.find((l) => l.accountId === "B")!.credit).toBe(163_800n);
  });

  it("finds pay periods", () => {
    const iso = (p: { start: Date; end: Date }) => [p.start.toISOString().slice(0, 10), p.end.toISOString().slice(0, 10)];
    expect(iso(nextPeriod("MONTHLY", null, new Date("2026-11-18")))).toEqual(["2026-11-01", "2026-11-30"]);
    expect(iso(nextPeriod("SEMIMONTHLY", new Date("2026-02-15"), new Date()))).toEqual(["2026-02-16", "2026-02-28"]);
    expect(iso(nextPeriod("WEEKLY", null, new Date("2026-11-18")))).toEqual(["2026-11-16", "2026-11-22"]); // Mon–Sun
    expect(iso(nextPeriod("BIWEEKLY", new Date("2026-11-22"), new Date()))).toEqual(["2026-11-23", "2026-12-06"]);
  });
});

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};
const ids: Record<string, string> = {};
const bal = async (code: string) => (await accountBalances(companyId)).find((a) => a.id === acct[code])!.balance;

describe("pay runs in the books", () => {
  beforeAll(async () => {
    await resetDb();
    const user = await db.user.create({ data: { email: "p@paynora.test", name: "Pat", passwordHash: "x" } });
    actor = { userId: user.id, userName: user.name };
    companyId = (await createCompany(actor, { name: "Payroll Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "General" })).id;
    for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
  });
  afterAll(async () => db.$disconnect());

  it("needs setting up before a pay run", async () => {
    await expect(previewPayRun(companyId, { periodStart: new Date("2026-11-01"), periodEnd: new Date("2026-11-30"), payDate: new Date("2026-11-30"), lines: [] })).rejects.toThrow(/Set up payroll/);
    await expect(savePayrollSettings(companyId, actor, { frequency: "MONTHLY", wagesAccountId: acct["1010"], liabilityAccountId: acct["2300"], defaultPayFromId: acct["1010"] })).rejects.toThrow(/isn't an expense/);
    const s = await savePayrollSettings(companyId, actor, { frequency: "MONTHLY", wagesAccountId: acct["6900"], liabilityAccountId: acct["2300"], defaultPayFromId: acct["1010"] });
    expect(s.employerTaxAccountId).toBe(acct["6910"]); // the template's Payroll taxes account
  });

  it("runs payroll for salaried and hourly staff and posts one entry", async () => {
    await savePayrollItem(companyId, actor, { name: "Income tax", kind: "EMPLOYEE_TAX", rateBps: 1000 });
    await savePayrollItem(companyId, actor, { name: "Pension", kind: "DEDUCTION", rateBps: 500 });
    await savePayrollItem(companyId, actor, { name: "Employer social tax", kind: "EMPLOYER_TAX", rateBps: 765 });
    await expect(savePayrollItem(companyId, actor, { name: "Pension", kind: "DEDUCTION", rateBps: 1 })).rejects.toThrow(/already/);
    ids.sal = (await saveEmployee(companyId, actor, { firstName: "Sara", lastName: "Lee", payType: "SALARY", payRate: 6_000_000n, startDate: new Date("2026-01-05") })).id;
    ids.hr = (await saveEmployee(companyId, actor, { firstName: "Omar", lastName: "Khan", payType: "HOURLY", payRate: 2_000n, defaultHours: 160_000n, startDate: new Date("2026-03-01") })).id;
    const input = { periodStart: new Date("2026-11-01"), periodEnd: new Date("2026-11-30"), payDate: new Date("2026-11-30"), lines: [{ employeeId: ids.sal }, { employeeId: ids.hr, hours: 150_000n }] };
    const p = await previewPayRun(companyId, input);
    expect(p.totals).toEqual({ gross: 800_000n, employeeTaxes: 80_000n, deductions: 40_000n, employerTaxes: 61_200n, net: 680_000n }); // 5,000 + 150 h × 20
    expect(await db.payRun.count()).toBe(0); // preview saves nothing
    const run = await runPayroll(companyId, actor, input);
    ids.run = run.id;
    expect(run.number).toBe(1);
    expect(await bal("6900")).toBe(800_000n);
    expect(await bal("6910")).toBe(61_200n);
    expect(await bal("2300")).toBe(181_200n);
    expect(await bal("1010")).toBe(-680_000n);
    expect(await payrollOwed(companyId)).toBe(181_200n);
    const stubs = await db.payStub.findMany({ where: { payRunId: run.id } });
    expect(stubs).toHaveLength(2);
    expect((await trialBalance(companyId)).balanced).toBe(true);
  });

  it("refuses to pay someone twice in one run or an inactive employee", async () => {
    const base = { periodStart: new Date("2026-12-01"), periodEnd: new Date("2026-12-31"), payDate: new Date("2026-12-31") };
    await expect(runPayroll(companyId, actor, { ...base, lines: [{ employeeId: ids.sal }, { employeeId: ids.sal }] })).rejects.toThrow(/only be paid once/);
    const e = await db.employee.findUniqueOrThrow({ where: { id: ids.hr } });
    await saveEmployee(companyId, actor, { ...e, isActive: false }, ids.hr);
    await expect(runPayroll(companyId, actor, { ...base, lines: [{ employeeId: ids.hr, hours: 1000n }] })).rejects.toThrow(/inactive/);
  });

  it("pays the tax office and clears what payroll owes", async () => {
    await payPayrollLiabilities(companyId, actor, { date: new Date("2026-12-10"), amount: 181_200n, payFromAccountId: acct["1010"], payee: "Tax office" });
    expect(await payrollOwed(companyId)).toBe(0n);
    await expect(payPayrollLiabilities(companyId, actor, { date: new Date("2026-12-10"), amount: 100n, payFromAccountId: acct["6900"] })).rejects.toThrow(/bank or cash/);
  });

  it("can't be reversed from the journal, but voids cleanly", async () => {
    const run = await db.payRun.findUniqueOrThrow({ where: { id: ids.run } });
    await expect(reverseJournalEntry(companyId, actor, run.journalEntryId)).rejects.toThrow(/payroll/);
    expect((await payrollSummary(companyId, new Date("2026-01-01"), new Date("2026-12-31")))[0]).toMatchObject({ name: "Omar Khan", gross: 300_000n });
    await voidPayRun(companyId, actor, ids.run);
    expect(await bal("6900")).toBe(0n);
    await expect(voidPayRun(companyId, actor, ids.run)).rejects.toThrow(/already void/);
    expect(await payrollSummary(companyId, new Date("2026-01-01"), new Date("2026-12-31"))).toEqual([]);
    expect((await trialBalance(companyId)).balanced).toBe(true);
  });

  it("keeps pay figures out of the audit log", async () => {
    const logs = await db.auditLog.findMany({ where: { companyId, entityType: "Employee" } });
    expect(JSON.stringify(logs)).not.toContain("6000000");
  });
});
