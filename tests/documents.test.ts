import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, reverseJournalEntry, trialBalance } from "@/lib/ledger/service";
import {
  createBill,
  createExpense,
  createInvoice,
  payBills,
  receivePayment,
  saveCustomer,
  saveItem,
  saveTaxRate,
  saveVendor,
  voidBill,
  voidInvoice,
  voidPayment,
} from "@/lib/documents/service";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};
const ids: Record<string, string> = {};

const bal = async (code: string) => (await accountBalances(companyId)).find((a) => a.id === acct[code])!.balance;

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "d@paynora.test", name: "Dana", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  const c = await createCompany(actor, { name: "Docs Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" });
  companyId = c.id;
  for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
});
afterAll(async () => db.$disconnect());

describe("contacts, items and tax rates", () => {
  it("creates customers, vendors, items and a tax rate, and refuses duplicates", async () => {
    ids.customer = (await saveCustomer(companyId, actor, { displayName: "Acme Ltd", email: "ap@acme.test", terms: 15 })).id;
    await expect(saveCustomer(companyId, actor, { displayName: "Acme Ltd" })).rejects.toThrow(/already a customer/);
    ids.vendor = (await saveVendor(companyId, actor, { displayName: "Landlord LLC" })).id;
    ids.item = (await saveItem(companyId, actor, { name: "Consulting hour", type: "SERVICE", salesPrice: 15000n, incomeAccountId: acct["4110"], taxable: true })).id;
    await expect(saveItem(companyId, actor, { name: "Bad", type: "SERVICE", incomeAccountId: acct["6500"], taxable: false })).rejects.toThrow(/income account/);
    ids.tax = (await saveTaxRate(companyId, actor, { name: "State tax", rateBps: 825 })).id;
    const tax = await db.taxRate.findUniqueOrThrow({ where: { id: ids.tax } });
    expect(tax.accountId).toBe(acct["2200"]);
  });
});

describe("invoices and payments", () => {
  it("posts an invoice to receivables, income and sales tax", async () => {
    const inv = await createInvoice(companyId, actor, {
      customerId: ids.customer,
      date: new Date("2026-11-02"),
      lines: [
        { itemId: ids.item, description: "", quantity: 10000n, unitPrice: 15000n, taxRateId: ids.tax }, // 10 h × 150.00
        { description: "Travel", quantity: 1000n, unitPrice: 12000n, accountId: acct["4900"] },
      ],
    });
    ids.inv = inv.id;
    expect(inv.number).toBe("INV-1001");
    expect(inv.subtotal).toBe(162000n);
    expect(inv.taxTotal).toBe(12375n);
    expect(inv.total).toBe(174375n);
    expect(inv.dueDate.toISOString().slice(0, 10)).toBe("2026-11-17"); // customer terms: 15 days
    expect(await bal("1100")).toBe(174375n);
    expect(await bal("4110")).toBe(150000n);
    expect(await bal("4900")).toBe(12000n);
    expect(await bal("2200")).toBe(12375n);
    const je = await db.journalEntry.findUniqueOrThrow({ where: { id: inv.journalEntryId } });
    expect(je.source).toBe("invoice");
    expect(je.reference).toBe("INV-1001");
    const second = await createInvoice(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-05"), lines: [{ description: "Retainer", quantity: 1000n, unitPrice: 50000n, accountId: acct["4100"] }] });
    expect(second.number).toBe("INV-1002");
    ids.inv2 = second.id;
  });

  it("won't reverse an invoice's entry from the journal", async () => {
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: ids.inv } });
    await expect(reverseJournalEntry(companyId, actor, inv.journalEntryId)).rejects.toThrow(/Void the invoice instead/);
  });

  it("receives a payment split across invoices and updates what is owed", async () => {
    const p = await receivePayment(companyId, actor, {
      customerId: ids.customer,
      date: new Date("2026-11-20"),
      amount: 100000n,
      depositAccountId: acct["1010"],
      applications: [{ docId: ids.inv, amount: 70000n }, { docId: ids.inv2, amount: 30000n }],
    });
    ids.payment = p.id;
    expect((await db.invoice.findUniqueOrThrow({ where: { id: ids.inv } })).amountPaid).toBe(70000n);
    expect(await bal("1010")).toBe(100000n);
    expect(await bal("1100")).toBe(174375n + 50000n - 100000n);
  });

  it("refuses over-payment and deposits into a non-bank account", async () => {
    await expect(receivePayment(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-21"), amount: 30000n, depositAccountId: acct["1010"], applications: [{ docId: ids.inv2, amount: 30000n }] })).rejects.toThrow(/still owed/);
    await expect(receivePayment(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-21"), amount: 100n, depositAccountId: acct["6500"], applications: [{ docId: ids.inv2, amount: 100n }] })).rejects.toThrow(/bank or cash/);
  });

  it("the database itself refuses amountPaid above the total", async () => {
    await expect(db.invoice.update({ where: { id: ids.inv2 }, data: { amountPaid: 999999n } })).rejects.toThrow();
  });

  it("won't void a paid invoice; voiding the payment then the invoice reverses everything", async () => {
    await expect(voidInvoice(companyId, actor, ids.inv)).rejects.toThrow(/payments/);
    await voidPayment(companyId, actor, ids.payment);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: ids.inv } })).amountPaid).toBe(0n);
    await voidInvoice(companyId, actor, ids.inv);
    await voidInvoice(companyId, actor, ids.inv2);
    for (const code of ["1100", "1010", "4110", "4900", "4100", "2200"]) expect(await bal(code)).toBe(0n);
    await expect(voidInvoice(companyId, actor, ids.inv)).rejects.toThrow(/already void/);
  });
});

describe("bills, bill payments and expenses", () => {
  it("posts a bill to expenses and payables, pays it, and voids it", async () => {
    const bill = await createBill(companyId, actor, {
      vendorId: ids.vendor,
      billNumber: "R-12",
      date: new Date("2026-11-01"),
      lines: [{ accountId: acct["6500"], amount: 200000n }, { accountId: acct["6800"], amount: 15050n, description: "Electric" }],
    });
    expect(bill.total).toBe(215050n);
    expect(await bal("2000")).toBe(215050n);
    expect(await bal("6500")).toBe(200000n);
    await expect(createBill(companyId, actor, { vendorId: ids.vendor, date: new Date("2026-11-01"), lines: [{ accountId: acct["1100"], amount: 100n }] })).rejects.toThrow(/expense category/);

    const bp = await payBills(companyId, actor, { vendorId: ids.vendor, date: new Date("2026-11-10"), amount: 215050n, paymentAccountId: acct["1010"], applications: [{ docId: bill.id, amount: 215050n }] });
    expect(await bal("2000")).toBe(0n);
    expect(await bal("1010")).toBe(-215050n);
    expect((await db.bill.findUniqueOrThrow({ where: { id: bill.id } })).amountPaid).toBe(215050n);

    await expect(voidBill(companyId, actor, bill.id)).rejects.toThrow(/payments/);
    const { voidBillPayment } = await import("@/lib/documents/service");
    await voidBillPayment(companyId, actor, bp.id);
    await voidBill(companyId, actor, bill.id);
    expect(await bal("6500")).toBe(0n);
    expect(await bal("1010")).toBe(0n);
  });

  it("records an expense paid by credit card", async () => {
    await createExpense(companyId, actor, {
      vendorId: ids.vendor,
      date: new Date("2026-11-12"),
      paymentAccountId: acct["2100"],
      lines: [{ accountId: acct["6300"], amount: 4599n }, { accountId: acct["6600"], amount: 2900n }],
    });
    expect(await bal("2100")).toBe(7499n); // card balance owed
    expect(await bal("6300")).toBe(4599n);
    await expect(createExpense(companyId, actor, { date: new Date("2026-11-12"), paymentAccountId: acct["6300"], lines: [{ accountId: acct["6600"], amount: 1n }] })).rejects.toThrow(/bank, cash or credit card/);
  });

  it("leaves the trial balance balanced after everything", async () => {
    expect((await trialBalance(companyId)).balanced).toBe(true);
    const audits = await db.auditLog.count({ where: { companyId, action: { in: ["invoice.create", "invoice.void", "payment.create", "payment.void", "bill.create", "expense.create"] } } });
    expect(audits).toBeGreaterThanOrEqual(7);
  });
});
