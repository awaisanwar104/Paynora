import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, trialBalance } from "@/lib/ledger/service";
import {
  createBill, createExpense, createInvoice, payBills, receivePayment, saveCustomer, saveItem, saveVendor, voidBill, voidInvoice, voidPayment,
} from "@/lib/documents/service";
import {
  applyCreditNote, chargeLateFees, createCreditNote, createEstimate, createSalesReceipt, customerStatement, invoiceEstimate,
  lateFeeCandidates, refundCreditNote, removeCreditApplication, saveLateFeeSettings, setEstimateStatus, voidCreditNote, voidRefund, voidSalesReceipt,
} from "@/lib/documents/sales-more";
import {
  applyVendorCredit, billPurchaseOrder, closePurchaseOrder, createPurchaseOrder, createVendorCredit, recordVendorRefund, removeVendorCreditApplication, voidVendorCredit,
} from "@/lib/documents/purchases-more";
import { parseFxRate } from "@/lib/fx";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};
const ids: Record<string, string> = {};

const bal = async (code: string) => (await accountBalances(companyId)).find((a) => a.id === acct[code])!.balance;
const balByType = async (detailType: string) => (await accountBalances(companyId)).filter((a) => a.detailType === detailType).reduce((s, a) => s + a.balance, 0n);
const balanced = async () => expect((await trialBalance(companyId)).balanced).toBe(true);
const item = (id: string) => db.item.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "s5@paynora.test", name: "Sam", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "Shop Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Retail" })).id;
  for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
  ids.customer = (await saveCustomer(companyId, actor, { displayName: "Walk-in Ltd" })).id;
  ids.vendor = (await saveVendor(companyId, actor, { displayName: "Widget Supply" })).id;
  ids.widget = (await saveItem(companyId, actor, {
    name: "Widget", type: "INVENTORY", salesPrice: 2500n, purchaseCost: 1000n, incomeAccountId: acct["4000"],
    expenseAccountId: acct["5000"], assetAccountId: acct["1200"], reorderPoint: 2000n, taxable: false,
  })).id;
  ids.service = (await saveItem(companyId, actor, { name: "Setup", type: "SERVICE", salesPrice: 5000n, incomeAccountId: acct["4000"], taxable: false })).id;
});
afterAll(async () => db.$disconnect());

describe("inventory", () => {
  it("needs inventory and cost accounts", async () => {
    await expect(saveItem(companyId, actor, { name: "Bad", type: "INVENTORY", incomeAccountId: acct["4000"], taxable: false })).rejects.toThrow(/inventory asset account/);
  });

  it("buys stock on a bill and an expense at cost, then sells at average cost", async () => {
    ids.bill = (await createBill(companyId, actor, {
      vendorId: ids.vendor, date: new Date("2026-11-01"),
      lines: [{ accountId: "", itemId: ids.widget, quantity: 10000n, amount: 10000n }], // 10 @ $10.00
    })).id;
    await createExpense(companyId, actor, {
      date: new Date("2026-11-02"), paymentAccountId: acct["1010"],
      lines: [{ accountId: "", itemId: ids.widget, quantity: 5000n, amount: 6500n }], // 5 @ $13.00
    });
    expect(await item(ids.widget)).toMatchObject({ qtyOnHand: 15000n, stockValue: 16500n });
    expect(await bal("1200")).toBe(16500n);

    const inv = await createInvoice(companyId, actor, {
      customerId: ids.customer, date: new Date("2026-11-03"),
      lines: [{ itemId: ids.widget, description: "", quantity: 3000n, unitPrice: 2500n }],
    });
    ids.invStock = inv.id;
    expect(await item(ids.widget)).toMatchObject({ qtyOnHand: 12000n, stockValue: 13200n }); // 3 × $11.00 out
    expect(await bal("5000")).toBe(3300n);
    expect(await bal("1200")).toBe(13200n);
    await balanced();
  });

  it("refuses to sell more than is on hand", async () => {
    await expect(createInvoice(companyId, actor, {
      customerId: ids.customer, date: new Date("2026-11-03"), lines: [{ itemId: ids.widget, description: "", quantity: 13000n, unitPrice: 2500n }],
    })).rejects.toThrow(/Only 12 of Widget in stock/);
    expect((await item(ids.widget)).qtyOnHand).toBe(12000n); // nothing half-done
  });

  it("puts stock back when the sale is voided, and won't void a purchase that's been sold", async () => {
    await voidInvoice(companyId, actor, ids.invStock);
    expect(await item(ids.widget)).toMatchObject({ qtyOnHand: 15000n, stockValue: 16500n });
    expect(await bal("5000")).toBe(0n);
    // Sell 12, then try to void the 10-unit bill.
    await createSalesReceipt(companyId, actor, { date: new Date("2026-11-04"), depositAccountId: acct["1000"], lines: [{ itemId: ids.widget, description: "", quantity: 12000n, unitPrice: 2500n }] });
    await expect(voidBill(companyId, actor, ids.bill)).rejects.toThrow(/has been sold/);
    await balanced();
  });
});

describe("sales receipts", () => {
  it("posts straight to the bank and can be voided", async () => {
    const before = await bal("1000");
    const r = await createSalesReceipt(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-05"), depositAccountId: acct["1000"], lines: [{ itemId: ids.service, description: "", quantity: 1000n, unitPrice: 5000n }] });
    expect(r.number).toBe("SR-1002");
    expect(await bal("1000")).toBe(before + 5000n);
    await voidSalesReceipt(companyId, actor, r.id);
    expect(await bal("1000")).toBe(before);
    await balanced();
  });
});

describe("estimates", () => {
  it("quotes without posting, then becomes an invoice once", async () => {
    const entries = await db.journalEntry.count({ where: { companyId } });
    const est = await createEstimate(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-06"), expiryDate: new Date("2026-12-06"), lines: [{ itemId: ids.service, description: "", quantity: 2000n, unitPrice: 5000n }] });
    expect(est).toMatchObject({ number: "EST-1001", total: 10000n, status: "PENDING" });
    expect(await db.journalEntry.count({ where: { companyId } })).toBe(entries);
    await setEstimateStatus(companyId, actor, est.id, "DECLINED");
    await expect(invoiceEstimate(companyId, actor, est.id, new Date("2026-11-07"))).rejects.toThrow(/declined/);
    await setEstimateStatus(companyId, actor, est.id, "ACCEPTED");
    const inv = await invoiceEstimate(companyId, actor, est.id, new Date("2026-11-07"));
    expect(inv.total).toBe(10000n);
    expect((await db.estimate.findUniqueOrThrow({ where: { id: est.id } })).status).toBe("INVOICED");
    await expect(invoiceEstimate(companyId, actor, est.id, new Date("2026-11-07"))).rejects.toThrow(/already been invoiced/);
    await voidInvoice(companyId, actor, inv.id);
    expect(await db.estimate.findUniqueOrThrow({ where: { id: est.id } })).toMatchObject({ status: "ACCEPTED", invoiceId: null });
  });
});

describe("credit notes and refunds", () => {
  it("lowers income and receivables, applies to invoices and refunds the rest", async () => {
    const inv = await createInvoice(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-08"), lines: [{ itemId: ids.service, description: "", quantity: 4000n, unitPrice: 5000n }] });
    const arBefore = await bal("1100");
    const cn = await createCreditNote(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-09"), lines: [{ itemId: ids.service, description: "Goodwill", quantity: 1000n, unitPrice: 8000n }] });
    expect(cn.number).toBe("CN-1001");
    expect(await bal("1100")).toBe(arBefore - 8000n);
    await expect(applyCreditNote(companyId, actor, cn.id, new Date("2026-11-09"), [{ docId: inv.id, amount: 9000n }])).rejects.toThrow(/Only \$80.00/);
    const [app] = await applyCreditNote(companyId, actor, cn.id, new Date("2026-11-09"), [{ docId: inv.id, amount: 5000n }]);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: inv.id } })).amountPaid).toBe(5000n);
    await expect(voidInvoice(companyId, actor, inv.id)).rejects.toThrow(/credits applied/);
    await expect(voidCreditNote(companyId, actor, cn.id)).rejects.toThrow(/has been used/);
    const cash = await bal("1010");
    const r = await refundCreditNote(companyId, actor, { creditNoteId: cn.id, date: new Date("2026-11-10"), amount: 3000n, accountId: acct["1010"] });
    expect(await bal("1010")).toBe(cash - 3000n);
    expect(await db.creditNote.findUniqueOrThrow({ where: { id: cn.id } })).toMatchObject({ amountUsed: 8000n });
    await expect(refundCreditNote(companyId, actor, { creditNoteId: cn.id, date: new Date("2026-11-10"), amount: 1n, accountId: acct["1010"] })).rejects.toThrow(/Only \$0.00/);
    await voidRefund(companyId, actor, r.id);
    await removeCreditApplication(companyId, actor, app.id);
    await voidCreditNote(companyId, actor, cn.id);
    expect(await bal("1100")).toBe(arBefore);
    await balanced();
  });

  it("puts returned stock back at average cost", async () => {
    const it0 = await item(ids.widget);
    const cn = await createCreditNote(companyId, actor, { customerId: ids.customer, date: new Date("2026-11-11"), lines: [{ itemId: ids.widget, description: "", quantity: 1000n, unitPrice: 2500n }] });
    const it1 = await item(ids.widget);
    expect(it1.qtyOnHand).toBe(it0.qtyOnHand + 1000n);
    expect(it1.stockValue - it0.stockValue).toBe((await db.creditNoteLine.findFirstOrThrow({ where: { creditNoteId: cn.id } })).costAmount);
    await voidCreditNote(companyId, actor, cn.id);
    expect(await item(ids.widget)).toMatchObject({ qtyOnHand: it0.qtyOnHand, stockValue: it0.stockValue });
    await balanced();
  });
});

describe("statements", () => {
  it("lists every movement with a running balance", async () => {
    const st = (await customerStatement(companyId, ids.customer, new Date("2026-11-01"), new Date("2026-11-30")))!;
    expect(st.opening).toBe(0n);
    const net = st.lines.reduce((s, l) => s + l.charge - l.credit, 0n);
    expect(st.closing).toBe(net);
    expect(st.lines.at(-1)?.balance).toBe(st.closing);
    expect(st.closing).toBe(st.open.reduce((s, o) => s + o.open, 0n));
  });
});

describe("purchase orders", () => {
  it("orders without posting, bills once, and reopens when the bill is voided", async () => {
    const po = await createPurchaseOrder(companyId, actor, { vendorId: ids.vendor, date: new Date("2026-11-12"), lines: [{ itemId: ids.widget, quantity: 4000n, unitCost: 1200n }, { accountId: acct["6300"], description: "Labels", quantity: 1000n, unitCost: 900n }] });
    expect(po).toMatchObject({ number: "PO-1001", total: 5700n, status: "OPEN" });
    await closePurchaseOrder(companyId, actor, po.id);
    await expect(billPurchaseOrder(companyId, actor, po.id, { date: new Date("2026-11-13") })).rejects.toThrow(/closed/);
    await closePurchaseOrder(companyId, actor, po.id, true);
    const q = (await item(ids.widget)).qtyOnHand;
    const bill = await billPurchaseOrder(companyId, actor, po.id, { date: new Date("2026-11-13"), billNumber: "V-77" });
    expect(bill.total).toBe(5700n);
    expect((await item(ids.widget)).qtyOnHand).toBe(q + 4000n);
    expect((await db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("BILLED");
    await voidBill(companyId, actor, bill.id);
    expect(await db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).toMatchObject({ status: "OPEN", billId: null });
    expect((await item(ids.widget)).qtyOnHand).toBe(q);
    await balanced();
  });
});

describe("vendor credits", () => {
  it("lowers payables, applies to bills and takes refunds", async () => {
    const bill = await createBill(companyId, actor, { vendorId: ids.vendor, date: new Date("2026-11-14"), lines: [{ accountId: acct["6300"], amount: 20000n }] });
    const vc = await createVendorCredit(companyId, actor, { vendorId: ids.vendor, date: new Date("2026-11-15"), reference: "CR-9", lines: [{ accountId: acct["6300"], amount: 6000n }] });
    expect(await bal("6300")).toBe(14000n);
    const [app] = await applyVendorCredit(companyId, actor, vc.id, new Date("2026-11-15"), [{ docId: bill.id, amount: 4000n }]);
    expect((await db.bill.findUniqueOrThrow({ where: { id: bill.id } })).amountPaid).toBe(4000n);
    const cash = await bal("1010");
    await recordVendorRefund(companyId, actor, { creditId: vc.id, date: new Date("2026-11-16"), amount: 2000n, accountId: acct["1010"] });
    expect(await bal("1010")).toBe(cash + 2000n);
    await expect(voidVendorCredit(companyId, actor, vc.id)).rejects.toThrow(/has been used/);
    await removeVendorCreditApplication(companyId, actor, app.id);
    expect((await db.bill.findUniqueOrThrow({ where: { id: bill.id } })).amountPaid).toBe(0n);
    await balanced();
  });
});

describe("multiple currencies", () => {
  it("posts a euro invoice at its rate and books the gain when paid at a better one", async () => {
    ids.eur = (await saveCustomer(companyId, actor, { displayName: "Berlin GmbH", currency: "EUR" })).id;
    await expect(createInvoice(companyId, actor, { customerId: ids.eur, date: new Date("2026-11-20"), lines: [{ itemId: ids.service, description: "", quantity: 1000n, unitPrice: 10000n }] })).rejects.toThrow(/no EUR exchange rate/);
    await db.exchangeRate.create({ data: { companyId, currency: "EUR", date: new Date("2026-11-01"), rate: parseFxRate("1.10") } });
    const ar0 = await bal("1100");
    const inv = await createInvoice(companyId, actor, { customerId: ids.eur, date: new Date("2026-11-20"), lines: [{ itemId: ids.service, description: "", quantity: 1000n, unitPrice: 10000n }] });
    expect(inv).toMatchObject({ currency: "EUR", total: 10000n, homeTotal: 11000n });
    expect(await bal("1100")).toBe(ar0 + 11000n);
    // Paid in two parts at different rates.
    const p1 = await receivePayment(companyId, actor, { customerId: ids.eur, date: new Date("2026-11-25"), amount: 4000n, depositAccountId: acct["1010"], fxRate: parseFxRate("1.20"), applications: [{ docId: inv.id, amount: 4000n }] });
    expect(p1.homeAmount).toBe(4800n);
    expect(await balByType("Exchange gain or loss")).toBe(-400n); // a gain: credit on an expense account
    await receivePayment(companyId, actor, { customerId: ids.eur, date: new Date("2026-11-26"), amount: 6000n, depositAccountId: acct["1010"], fxRate: parseFxRate("1.05"), applications: [{ docId: inv.id, amount: 6000n }] });
    expect(await bal("1100")).toBe(ar0); // receivable fully cleared in dollars
    expect(await db.invoice.findUniqueOrThrow({ where: { id: inv.id } })).toMatchObject({ amountPaid: 10000n, homePaid: 11000n });
    expect(await balByType("Exchange gain or loss")).toBe(-400n + 300n); // 6,000 × (1.10 − 1.05) lost
    await voidPayment(companyId, actor, p1.id);
    expect(await db.invoice.findUniqueOrThrow({ where: { id: inv.id } })).toMatchObject({ amountPaid: 6000n, homePaid: 6600n });
    await balanced();
  });

  it("won't change a customer's currency once they have documents", async () => {
    await expect(saveCustomer(companyId, actor, { displayName: "Berlin GmbH", currency: "GBP" }, ids.eur)).rejects.toThrow(/can't change/);
  });

  it("pays a foreign bill and books the loss when the rate moved against us", async () => {
    const v = await saveVendor(companyId, actor, { displayName: "London Ltd", currency: "GBP" });
    const bill = await createBill(companyId, actor, { vendorId: v.id, date: new Date("2026-11-20"), fxRate: parseFxRate("1.25"), lines: [{ accountId: acct["6400"], amount: 10000n }] });
    expect(bill.homeTotal).toBe(12500n);
    const fx0 = await balByType("Exchange gain or loss");
    await payBills(companyId, actor, { vendorId: v.id, date: new Date("2026-11-28"), amount: 10000n, paymentAccountId: acct["1010"], fxRate: parseFxRate("1.30"), applications: [{ docId: bill.id, amount: 10000n }] });
    expect(await balByType("Exchange gain or loss")).toBe(fx0 + 500n);
    await balanced();
  });
});

describe("late fees", () => {
  it("charges each overdue invoice once, after the grace period", async () => {
    const inv = await createInvoice(companyId, actor, { customerId: ids.customer, date: new Date("2026-10-01"), dueDate: new Date("2026-10-15"), lines: [{ itemId: ids.service, description: "", quantity: 2000n, unitPrice: 5000n }] });
    await saveLateFeeSettings(companyId, actor, { type: "PERCENT", bps: 150, graceDays: 5, auto: false });
    expect((await lateFeeCandidates(companyId, new Date("2026-10-20"))).find((c) => c.id === inv.id)).toBeUndefined(); // still in grace
    const due = (await lateFeeCandidates(companyId, new Date("2026-11-01"))).find((c) => c.id === inv.id);
    expect(due?.fee).toBe(150n); // 1.5% of $100.00
    const [fee] = await chargeLateFees(companyId, actor, [inv.id], new Date("2026-11-01"));
    expect(fee).toMatchObject({ total: 150n, lateFeeForId: inv.id });
    expect((await lateFeeCandidates(companyId, new Date("2026-11-02"))).find((c) => c.id === inv.id)).toBeUndefined();
    const income = await db.account.findFirstOrThrow({ where: { companyId, detailType: "Late fee income" } });
    expect((await accountBalances(companyId)).find((a) => a.id === income.id)!.balance).toBe(150n);
    await balanced();
  });
});
