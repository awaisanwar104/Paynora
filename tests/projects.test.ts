import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createCompany, trialBalance } from "@/lib/ledger/service";
import { createBill, createExpense, createInvoice, saveCustomer, saveItem, saveVendor, voidInvoice } from "@/lib/documents/service";
import { saveEmployee } from "@/lib/payroll/service";
import { deleteTime, formatDuration, invoiceTime, logTime, minutesToMilliHours, parseDuration, projectFigures, saveProject, unbilledTime } from "@/lib/projects/service";
import { resetDb } from "./reset";

describe("durations", () => {
  it("reads hours in the ways people type them", () => {
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("1.5")).toBe(90);
    expect(parseDuration("2h")).toBe(120);
    expect(parseDuration("45m")).toBe(45);
    expect(() => parseDuration("abc")).toThrow(/isn't a time/);
    expect(() => parseDuration("25")).toThrow(/24 hours/);
    expect(formatDuration(135)).toBe("2:15");
    expect(minutesToMilliHours(90)).toBe(1500n);
    expect(minutesToMilliHours(20)).toBe(333n);
  });
});

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};
const ids: Record<string, string> = {};

describe("projects and time", () => {
  beforeAll(async () => {
    await resetDb();
    const user = await db.user.create({ data: { email: "t@paynora.test", name: "Tess", passwordHash: "x" } });
    actor = { userId: user.id, userName: user.name };
    companyId = (await createCompany(actor, { name: "Time Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" })).id;
    for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
    ids.customer = (await saveCustomer(companyId, actor, { displayName: "Acme" })).id;
    ids.other = (await saveCustomer(companyId, actor, { displayName: "Other Co" })).id;
    ids.vendor = (await saveVendor(companyId, actor, { displayName: "Supplies Inc" })).id;
    ids.item = (await saveItem(companyId, actor, { name: "Design hour", type: "SERVICE", salesPrice: 12_000n, incomeAccountId: acct["4110"], taxable: false })).id;
    ids.emp = (await saveEmployee(companyId, actor, { firstName: "Ana", lastName: "Ruiz", payType: "HOURLY", payRate: 3_000n, startDate: new Date("2026-01-01") })).id;
  });
  afterAll(async () => db.$disconnect());

  it("creates projects and refuses duplicates", async () => {
    ids.project = (await saveProject(companyId, actor, { name: "Website", customerId: ids.customer, hourlyRate: 10_000n, budget: 500_000n })).id;
    await expect(saveProject(companyId, actor, { name: "Website" })).rejects.toThrow(/already a project/);
  });

  it("logs time, using the project's customer and rate", async () => {
    const t = await logTime(companyId, actor, { date: new Date("2026-11-03"), minutes: 120, employeeId: ids.emp, projectId: ids.project, billable: true, description: "Wireframes" });
    expect(t).toMatchObject({ customerId: ids.customer, rate: 10_000n, personName: "Ana Ruiz" });
    ids.t1 = t.id;
    ids.t2 = (await logTime(companyId, actor, { date: new Date("2026-11-04"), minutes: 90, projectId: ids.project, itemId: ids.item, billable: true, rate: 12_000n })).id;
    ids.t3 = (await logTime(companyId, actor, { date: new Date("2026-11-05"), minutes: 60, projectId: ids.project })).id; // not billable
    await expect(logTime(companyId, actor, { date: new Date("2026-11-05"), minutes: 60, billable: true })).rejects.toThrow(/needs a customer/);
    await expect(logTime(companyId, actor, { date: new Date("2026-11-05"), minutes: 60, projectId: ids.project, customerId: ids.other })).rejects.toThrow(/different customer/);
    expect(await unbilledTime(companyId, ids.customer)).toHaveLength(2);
  });

  it("bills time on one invoice, once", async () => {
    const inv = await invoiceTime(companyId, actor, { customerId: ids.customer, entryIds: [ids.t1, ids.t2], date: new Date("2026-11-30") });
    ids.inv = inv.id;
    expect(inv.total).toBe(38_000n); // 2 h × 100 + 1.5 h × 120
    expect(inv.projectId).toBe(ids.project);
    const lines = await db.invoiceLine.findMany({ where: { invoiceId: inv.id }, orderBy: { position: "asc" } });
    expect(lines[0]).toMatchObject({ accountId: acct["4100"], amount: 20_000n });
    expect(lines[0].description).toContain("Wireframes");
    expect(lines[1]).toMatchObject({ itemId: ids.item, amount: 18_000n });
    await expect(invoiceTime(companyId, actor, { customerId: ids.customer, entryIds: [ids.t1], date: new Date("2026-11-30") })).rejects.toThrow(/already on an invoice/);
    await expect(invoiceTime(companyId, actor, { customerId: ids.customer, entryIds: [ids.t3], date: new Date("2026-11-30") })).rejects.toThrow(/Only billable/);
    await expect(deleteTime(companyId, actor, ids.t1)).rejects.toThrow(/on an invoice/);
    expect(await unbilledTime(companyId, ids.customer)).toHaveLength(0);
  });

  it("works out project profit from invoices, costs and labour", async () => {
    await createBill(companyId, actor, { vendorId: ids.vendor, date: new Date("2026-11-10"), projectId: ids.project, lines: [{ accountId: acct["6300"], amount: 5_000n }] });
    await createExpense(companyId, actor, { date: new Date("2026-11-11"), paymentAccountId: acct["1010"], projectId: ids.project, lines: [{ accountId: acct["6700"], amount: 2_500n }] });
    await expect(createInvoice(companyId, actor, { customerId: ids.other, date: new Date("2026-11-11"), projectId: ids.project, lines: [{ description: "x", quantity: 1000n, unitPrice: 100n, accountId: acct["4100"] }] })).rejects.toThrow(/different customer/);
    const [f] = await projectFigures(companyId, ids.project);
    expect(f).toMatchObject({ income: 38_000n, costs: 7_500n, minutes: 270, laborCost: 6_000n, profit: 24_500n, unbilled: 0n }); // Ana: 2 h × 30
    expect((await trialBalance(companyId)).balanced).toBe(true);
  });

  it("frees the time when its invoice is voided", async () => {
    await voidInvoice(companyId, actor, ids.inv);
    expect(await unbilledTime(companyId, ids.customer)).toHaveLength(2);
    const [f] = await projectFigures(companyId, ids.project);
    expect(f.income).toBe(0n);
    expect(f.unbilled).toBe(38_000n);
    await deleteTime(companyId, actor, ids.t3);
    await saveProject(companyId, actor, { name: "Website", customerId: ids.customer, status: "COMPLETED" }, ids.project);
    await expect(createExpense(companyId, actor, { date: new Date("2026-11-12"), paymentAccountId: acct["1010"], projectId: ids.project, lines: [{ accountId: acct["6700"], amount: 100n }] })).rejects.toThrow(/completed/);
  });
});
