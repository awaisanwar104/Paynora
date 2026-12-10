// Sales and expense documents. Each posts exactly one journal entry, in the same transaction,
// through the ledger service. Voiding reverses that entry; documents are never edited.
import type { Account, ItemType, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { formatAmount } from "../money";
import {
  addDays,
  billEntryLines,
  billPaymentEntryLines,
  documentTotals,
  expenseEntryLines,
  invoiceEntryLines,
  lineAmount,
  paymentEntryLines,
  taxAmount,
  validateApplications,
  type AccountAmount,
  type OpenDoc,
} from "./calc";

export const DEPOSIT_DETAIL_TYPES = ["Bank", "Cash"];
export const PAYMENT_DETAIL_TYPES = ["Bank", "Cash", "Credit card"];

// ---------------------------------------------------------------- helpers

async function systemAccount(tx: Tx, companyId: string, detailType: string): Promise<Account> {
  const a = await tx.account.findFirst({ where: { companyId, detailType, isSystem: true } });
  if (!a) throw new LedgerError(`This company has no ${detailType.toLowerCase()} account.`);
  return a;
}

async function activeAccount(tx: Tx, companyId: string, id: string, what: string): Promise<Account> {
  const a = await tx.account.findFirst({ where: { id, companyId } });
  if (!a) throw new LedgerError(`Choose ${what}.`);
  if (!a.isActive) throw new LedgerError(`${a.name} is inactive.`);
  return a;
}

/** Accounts that money can be spent on: expenses, and assets bought (but not receivables or bank). */
function assertSpendAccount(a: Account) {
  const ok = a.type === "EXPENSE" || (a.type === "ASSET" && !["Accounts receivable", ...DEPOSIT_DETAIL_TYPES].includes(a.detailType));
  if (!ok) throw new LedgerError(`${a.name} can't be used as an expense category.`);
}

function money(minor: bigint, currency: string) {
  return formatAmount(minor, currency, { symbol: true });
}

async function currencyOf(tx: Tx, companyId: string) {
  return (await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { currency: true } })).currency;
}


/** A project to tag a document with: must exist, be active and (for a customer document) belong to that customer. */
async function projectFor(tx: Tx, companyId: string, projectId: string | null | undefined, customerId?: string) {
  if (!projectId) return null;
  const p = await tx.project.findFirst({ where: { id: projectId, companyId } });
  if (!p) throw new LedgerError("That project doesn't exist.");
  if (p.status !== "ACTIVE") throw new LedgerError(`${p.name} is completed. Reopen it to add to it.`);
  if (customerId && p.customerId && p.customerId !== customerId) throw new LedgerError(`${p.name} is for a different customer.`);
  return p;
}

// ---------------------------------------------------------------- contacts

export interface ContactInput {
  displayName: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  terms?: number | null;
  notes?: string | null;
  isActive?: boolean;
}

export async function saveCustomer(companyId: string, actor: Actor, input: ContactInput, id?: string) {
  return db.$transaction(async (tx) => {
    const clash = await tx.customer.findFirst({ where: { companyId, displayName: input.displayName, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a customer called "${input.displayName}".`);
    const { address, ...rest } = input;
    const data = { ...rest, billingAddress: address };
    if (!id) {
      const c = await tx.customer.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "customer.create", entityType: "Customer", entityId: c.id, summary: `Added customer ${c.displayName}`, after: c });
      return c;
    }
    const before = await tx.customer.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Customer not found.");
    const after = await tx.customer.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "customer.update", entityType: "Customer", entityId: id, summary: `Updated customer ${after.displayName}`, before, after });
    return after;
  });
}

export async function saveVendor(companyId: string, actor: Actor, input: ContactInput, id?: string) {
  return db.$transaction(async (tx) => {
    const clash = await tx.vendor.findFirst({ where: { companyId, displayName: input.displayName, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a vendor called "${input.displayName}".`);
    if (!id) {
      const v = await tx.vendor.create({ data: { ...input, companyId } });
      await audit(tx, companyId, actor, { action: "vendor.create", entityType: "Vendor", entityId: v.id, summary: `Added vendor ${v.displayName}`, after: v });
      return v;
    }
    const before = await tx.vendor.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Vendor not found.");
    const after = await tx.vendor.update({ where: { id }, data: input });
    await audit(tx, companyId, actor, { action: "vendor.update", entityType: "Vendor", entityId: id, summary: `Updated vendor ${after.displayName}`, before, after });
    return after;
  });
}

// ---------------------------------------------------------------- products and services

export interface ItemInput {
  name: string;
  sku?: string | null;
  type: ItemType;
  description?: string | null;
  salesPrice?: bigint | null;
  incomeAccountId: string;
  purchaseCost?: bigint | null;
  expenseAccountId?: string | null;
  taxable: boolean;
  isActive?: boolean;
}

export async function saveItem(companyId: string, actor: Actor, input: ItemInput, id?: string) {
  return db.$transaction(async (tx) => {
    const clash = await tx.item.findFirst({ where: { companyId, name: input.name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a product or service called "${input.name}".`);
    const inc = await activeAccount(tx, companyId, input.incomeAccountId, "an income account");
    if (inc.type !== "INCOME") throw new LedgerError("The income account must be an income account.");
    if (input.expenseAccountId) assertSpendAccount(await activeAccount(tx, companyId, input.expenseAccountId, "an expense account"));
    if (!id) {
      const it = await tx.item.create({ data: { ...input, companyId } });
      await audit(tx, companyId, actor, { action: "item.create", entityType: "Item", entityId: it.id, summary: `Added product/service ${it.name}`, after: it });
      return it;
    }
    const before = await tx.item.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Product or service not found.");
    const after = await tx.item.update({ where: { id }, data: input });
    await audit(tx, companyId, actor, { action: "item.update", entityType: "Item", entityId: id, summary: `Updated product/service ${after.name}`, before, after });
    return after;
  });
}

// ---------------------------------------------------------------- tax rates

export async function saveTaxRate(
  companyId: string,
  actor: Actor,
  input: { name: string; rateBps: number; accountId?: string | null; isActive?: boolean },
  id?: string,
) {
  return db.$transaction(async (tx) => {
    const clash = await tx.taxRate.findFirst({ where: { companyId, name: input.name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a tax rate called "${input.name}".`);
    const account = input.accountId
      ? await activeAccount(tx, companyId, input.accountId, "a tax account")
      : await systemAccount(tx, companyId, "Tax payable");
    if (account.type !== "LIABILITY") throw new LedgerError("Tax must be owed into a liability account.");
    const data = { name: input.name, rateBps: input.rateBps, accountId: account.id, isActive: input.isActive ?? true };
    if (!id) {
      const t = await tx.taxRate.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "taxrate.create", entityType: "TaxRate", entityId: t.id, summary: `Added tax rate ${t.name}`, after: t });
      return t;
    }
    const before = await tx.taxRate.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Tax rate not found.");
    const after = await tx.taxRate.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "taxrate.update", entityType: "TaxRate", entityId: id, summary: `Updated tax rate ${after.name}`, before, after });
    return after;
  });
}

// ---------------------------------------------------------------- invoices

export interface InvoiceLineInput {
  itemId?: string | null;
  description: string;
  quantity: bigint; // thousandths
  unitPrice: bigint;
  accountId?: string | null; // defaults to the item's income account
  taxRateId?: string | null;
}

export interface InvoiceInput {
  customerId: string;
  date: Date;
  dueDate?: Date | null;
  memo?: string | null;
  projectId?: string | null;
  lines: InvoiceLineInput[];
}

export async function createInvoice(companyId: string, actor: Actor, input: InvoiceInput) {
  return db.$transaction((tx) => createInvoiceTx(tx, companyId, actor, input));
}

/** Create an invoice inside a caller's transaction (used when billing time). */
export async function createInvoiceTx(tx: Tx, companyId: string, actor: Actor, input: InvoiceInput) {
  {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
    if (!customer) throw new LedgerError("Choose a customer.");
    if (!customer.isActive) throw new LedgerError(`${customer.displayName} is inactive.`);
    if (input.lines.length === 0) throw new LedgerError("Add at least one line to the invoice.");
    const project = await projectFor(tx, companyId, input.projectId, customer.id);

    const priced = [];
    for (const [i, l] of input.lines.entries()) {
      const n = i + 1;
      const item = l.itemId ? await tx.item.findFirst({ where: { id: l.itemId, companyId } }) : null;
      if (l.itemId && !item) throw new LedgerError(`Line ${n}: that product or service doesn't exist.`);
      const accountId = l.accountId || item?.incomeAccountId;
      if (!accountId) throw new LedgerError(`Line ${n}: choose a product or service, or an income account.`);
      const account = await activeAccount(tx, companyId, accountId, `an income account on line ${n}`);
      if (account.type !== "INCOME") throw new LedgerError(`Line ${n}: ${account.name} isn't an income account.`);
      const description = (l.description || item?.name || "").trim();
      if (!description) throw new LedgerError(`Line ${n}: add a description.`);
      const amount = lineAmount(l.quantity, l.unitPrice);
      let tax = 0n;
      let taxAccountId: string | null = null;
      if (l.taxRateId) {
        const rate = await tx.taxRate.findFirst({ where: { id: l.taxRateId, companyId } });
        if (!rate || !rate.isActive) throw new LedgerError(`Line ${n}: choose an active tax rate.`);
        tax = taxAmount(amount, rate.rateBps);
        taxAccountId = rate.accountId;
      }
      priced.push({ ...l, description, itemId: item?.id ?? null, accountId, amount, taxAmount: tax, taxAccountId, position: i });
    }
    const totals = documentTotals(priced);

    const updated = await tx.company.update({
      where: { id: companyId },
      data: { nextInvoiceNumber: { increment: 1 } },
      select: { nextInvoiceNumber: true, invoicePrefix: true },
    });
    const number = `${updated.invoicePrefix}${updated.nextInvoiceNumber - 1}`;
    const ar = await systemAccount(tx, companyId, "Accounts receivable");
    const label = `Invoice ${number} · ${customer.displayName}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: label,
      reference: number,
      source: "invoice",
      lines: invoiceEntryLines(ar.id, priced, label),
    });
    const terms = customer.terms ?? company.defaultTerms;
    const dueDate = input.dueDate ?? addDays(input.date, terms);
    if (toLedgerDate(dueDate) < toLedgerDate(input.date)) throw new LedgerError("The due date can't be before the invoice date.");
    const invoice = await tx.invoice.create({
      data: {
        companyId,
        number,
        customerId: customer.id,
        date: toLedgerDate(input.date),
        dueDate: toLedgerDate(dueDate),
        memo: input.memo || null,
        projectId: project?.id ?? null,
        ...totals,
        journalEntryId: entry.id,
        createdById: actor.userId,
        lines: {
          create: priced.map((l) => ({
            itemId: l.itemId,
            description: l.description,
            quantity: quantityDecimal(l.quantity),
            unitPrice: l.unitPrice,
            amount: l.amount,
            accountId: l.accountId,
            taxRateId: l.taxRateId || null,
            taxAmount: l.taxAmount,
            position: l.position,
          })),
        },
      },
    });
    await audit(tx, companyId, actor, {
      action: "invoice.create",
      entityType: "Invoice",
      entityId: invoice.id,
      summary: `Created invoice ${number} for ${customer.displayName}, ${money(totals.total, company.currency)}`,
      after: invoice,
    });
    return invoice;
  }
}

function quantityDecimal(milli: bigint): Prisma.Decimal | string {
  const whole = milli / 1000n;
  const frac = (milli % 1000n).toString().padStart(3, "0");
  return `${whole}.${frac}`;
}

export async function voidInvoice(companyId: string, actor: Actor, invoiceId: string) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, companyId } });
    if (!inv) throw new LedgerError("Invoice not found.");
    if (inv.status === "VOID") throw new LedgerError("This invoice is already void.");
    if (inv.amountPaid > 0n) throw new LedgerError("This invoice has payments. Void those payments first.");
    await reverseEntryTx(tx, companyId, actor, inv.journalEntryId, { memo: `Void of invoice ${inv.number}` });
    const after = await tx.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
    // Time billed on this invoice can be billed again.
    await tx.timeEntry.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
    await audit(tx, companyId, actor, { action: "invoice.void", entityType: "Invoice", entityId: inv.id, summary: `Voided invoice ${inv.number}`, before: { status: inv.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- customer payments

export interface ApplicationInput {
  docId: string;
  amount: bigint;
}

export interface PaymentInput {
  customerId: string;
  date: Date;
  amount: bigint;
  depositAccountId: string;
  method?: string | null;
  reference?: string | null;
  memo?: string | null;
  applications: ApplicationInput[];
}

export async function receivePayment(companyId: string, actor: Actor, input: PaymentInput) {
  return db.$transaction(async (tx) => {
    const currency = await currencyOf(tx, companyId);
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
    if (!customer) throw new LedgerError("Choose a customer.");
    const deposit = await activeAccount(tx, companyId, input.depositAccountId, "an account to deposit to");
    if (deposit.type !== "ASSET" || !DEPOSIT_DETAIL_TYPES.includes(deposit.detailType)) {
      throw new LedgerError("Deposit payments into a bank or cash account.");
    }
    const invoices = await tx.invoice.findMany({ where: { companyId, customerId: customer.id, status: "POSTED" } });
    const open = new Map<string, OpenDoc>(invoices.map((i) => [i.id, { id: i.id, label: `Invoice ${i.number}`, total: i.total, amountPaid: i.amountPaid }]));
    const apps = validateApplications(input.amount, input.applications, open);
    const ar = await systemAccount(tx, companyId, "Accounts receivable");
    const label = `Payment from ${customer.displayName}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: label,
      reference: input.reference || null,
      source: "payment",
      lines: paymentEntryLines(deposit.id, ar.id, input.amount, label),
    });
    for (const a of apps) await applyToInvoice(tx, a.docId, a.amount);
    const payment = await tx.payment.create({
      data: {
        companyId,
        customerId: customer.id,
        date: toLedgerDate(input.date),
        amount: input.amount,
        depositAccountId: deposit.id,
        method: input.method || null,
        reference: input.reference || null,
        memo: input.memo || null,
        journalEntryId: entry.id,
        createdById: actor.userId,
        applications: { create: apps.map((a) => ({ invoiceId: a.docId, amount: a.amount })) },
      },
    });
    await audit(tx, companyId, actor, {
      action: "payment.create",
      entityType: "Payment",
      entityId: payment.id,
      summary: `Received ${money(input.amount, currency)} from ${customer.displayName}`,
      after: { ...payment, applications: apps },
    });
    return payment;
  });
}

/** Add to an invoice's paid amount; the WHERE clause makes over-payment impossible even under concurrency. */
async function applyToInvoice(tx: Tx, invoiceId: string, amount: bigint) {
  const n = await tx.$executeRaw`UPDATE "Invoice" SET "amountPaid" = "amountPaid" + ${amount}
    WHERE id = ${invoiceId} AND status = 'POSTED' AND "amountPaid" + ${amount} <= total AND "amountPaid" + ${amount} >= 0`;
  if (n !== 1) throw new LedgerError("That invoice changed while you were working. Reload and try again.");
}

export async function voidPayment(companyId: string, actor: Actor, paymentId: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findFirst({ where: { id: paymentId, companyId }, include: { applications: true, customer: true } });
    if (!p) throw new LedgerError("Payment not found.");
    if (p.status === "VOID") throw new LedgerError("This payment is already void.");
    await reverseEntryTx(tx, companyId, actor, p.journalEntryId, { memo: `Void of payment from ${p.customer.displayName}` });
    for (const a of p.applications) await applyToInvoice(tx, a.invoiceId, -a.amount);
    const after = await tx.payment.update({ where: { id: p.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "payment.void", entityType: "Payment", entityId: p.id, summary: `Voided payment from ${p.customer.displayName}`, before: { status: p.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- bills

export interface BillInput {
  vendorId: string;
  billNumber?: string | null;
  date: Date;
  dueDate?: Date | null;
  memo?: string | null;
  projectId?: string | null;
  lines: AccountAmount[];
}

async function checkSpendLines(tx: Tx, companyId: string, lines: AccountAmount[]) {
  const used = lines.filter((l) => l.accountId || l.amount !== 0n);
  if (used.length === 0) throw new LedgerError("Add at least one line.");
  for (const [i, l] of used.entries()) {
    if (l.amount < 0n) throw new LedgerError(`Line ${i + 1}: amounts can't be negative.`);
    assertSpendAccount(await activeAccount(tx, companyId, l.accountId, `a category on line ${i + 1}`));
  }
  return used;
}

export async function createBill(companyId: string, actor: Actor, input: BillInput) {
  return db.$transaction(async (tx) => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const vendor = await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } });
    if (!vendor) throw new LedgerError("Choose a vendor.");
    if (!vendor.isActive) throw new LedgerError(`${vendor.displayName} is inactive.`);
    const lines = await checkSpendLines(tx, companyId, input.lines);
    const project = await projectFor(tx, companyId, input.projectId);
    const total = lines.reduce((s, l) => s + l.amount, 0n);
    const ap = await systemAccount(tx, companyId, "Accounts payable");
    const label = `Bill${input.billNumber ? ` ${input.billNumber}` : ""} · ${vendor.displayName}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: label,
      reference: input.billNumber || null,
      source: "bill",
      lines: billEntryLines(ap.id, lines, label),
    });
    const dueDate = input.dueDate ?? addDays(input.date, vendor.terms ?? company.defaultTerms);
    if (toLedgerDate(dueDate) < toLedgerDate(input.date)) throw new LedgerError("The due date can't be before the bill date.");
    const bill = await tx.bill.create({
      data: {
        companyId,
        vendorId: vendor.id,
        billNumber: input.billNumber || null,
        date: toLedgerDate(input.date),
        dueDate: toLedgerDate(dueDate),
        memo: input.memo || null,
        projectId: project?.id ?? null,
        total,
        journalEntryId: entry.id,
        createdById: actor.userId,
        lines: { create: lines.map((l, i) => ({ accountId: l.accountId, description: l.description || null, amount: l.amount, position: i })) },
      },
    });
    await audit(tx, companyId, actor, { action: "bill.create", entityType: "Bill", entityId: bill.id, summary: `Entered bill from ${vendor.displayName}, ${money(total, company.currency)}`, after: bill });
    return bill;
  });
}

export async function voidBill(companyId: string, actor: Actor, billId: string) {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findFirst({ where: { id: billId, companyId }, include: { vendor: true } });
    if (!bill) throw new LedgerError("Bill not found.");
    if (bill.status === "VOID") throw new LedgerError("This bill is already void.");
    if (bill.amountPaid > 0n) throw new LedgerError("This bill has payments. Void those payments first.");
    await reverseEntryTx(tx, companyId, actor, bill.journalEntryId, { memo: `Void of bill from ${bill.vendor.displayName}` });
    const after = await tx.bill.update({ where: { id: bill.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "bill.void", entityType: "Bill", entityId: bill.id, summary: `Voided bill from ${bill.vendor.displayName}`, before: { status: bill.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- paying bills

export interface BillPaymentInput {
  vendorId: string;
  date: Date;
  amount: bigint;
  paymentAccountId: string;
  reference?: string | null;
  memo?: string | null;
  applications: ApplicationInput[];
}

async function payAccount(tx: Tx, companyId: string, id: string) {
  const a = await activeAccount(tx, companyId, id, "the account it was paid from");
  if (!PAYMENT_DETAIL_TYPES.includes(a.detailType)) throw new LedgerError("Pay from a bank, cash or credit card account.");
  return a;
}

export async function payBills(companyId: string, actor: Actor, input: BillPaymentInput) {
  return db.$transaction(async (tx) => {
    const currency = await currencyOf(tx, companyId);
    const vendor = await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } });
    if (!vendor) throw new LedgerError("Choose a vendor.");
    const from = await payAccount(tx, companyId, input.paymentAccountId);
    const bills = await tx.bill.findMany({ where: { companyId, vendorId: vendor.id, status: "POSTED" } });
    const open = new Map<string, OpenDoc>(bills.map((b) => [b.id, { id: b.id, label: `Bill ${b.billNumber ?? formatDay(b.date)}`, total: b.total, amountPaid: b.amountPaid }]));
    const apps = validateApplications(input.amount, input.applications, open);
    const ap = await systemAccount(tx, companyId, "Accounts payable");
    const label = `Payment to ${vendor.displayName}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: label,
      reference: input.reference || null,
      source: "bill payment",
      lines: billPaymentEntryLines(ap.id, from.id, input.amount, label),
    });
    for (const a of apps) await applyToBill(tx, a.docId, a.amount);
    const bp = await tx.billPayment.create({
      data: {
        companyId,
        vendorId: vendor.id,
        date: toLedgerDate(input.date),
        amount: input.amount,
        paymentAccountId: from.id,
        reference: input.reference || null,
        memo: input.memo || null,
        journalEntryId: entry.id,
        createdById: actor.userId,
        applications: { create: apps.map((a) => ({ billId: a.docId, amount: a.amount })) },
      },
    });
    await audit(tx, companyId, actor, { action: "billpayment.create", entityType: "BillPayment", entityId: bp.id, summary: `Paid ${money(input.amount, currency)} to ${vendor.displayName}`, after: { ...bp, applications: apps } });
    return bp;
  });
}

function formatDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

async function applyToBill(tx: Tx, billId: string, amount: bigint) {
  const n = await tx.$executeRaw`UPDATE "Bill" SET "amountPaid" = "amountPaid" + ${amount}
    WHERE id = ${billId} AND status = 'POSTED' AND "amountPaid" + ${amount} <= total AND "amountPaid" + ${amount} >= 0`;
  if (n !== 1) throw new LedgerError("That bill changed while you were working. Reload and try again.");
}

export async function voidBillPayment(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.billPayment.findFirst({ where: { id, companyId }, include: { applications: true, vendor: true } });
    if (!p) throw new LedgerError("Payment not found.");
    if (p.status === "VOID") throw new LedgerError("This payment is already void.");
    await reverseEntryTx(tx, companyId, actor, p.journalEntryId, { memo: `Void of payment to ${p.vendor.displayName}` });
    for (const a of p.applications) await applyToBill(tx, a.billId, -a.amount);
    const after = await tx.billPayment.update({ where: { id: p.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "billpayment.void", entityType: "BillPayment", entityId: p.id, summary: `Voided payment to ${p.vendor.displayName}`, before: { status: p.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- expenses

export interface ExpenseInput {
  vendorId?: string | null;
  date: Date;
  paymentAccountId: string;
  reference?: string | null;
  memo?: string | null;
  projectId?: string | null;
  lines: AccountAmount[];
}

export async function createExpense(companyId: string, actor: Actor, input: ExpenseInput) {
  return db.$transaction(async (tx) => {
    const currency = await currencyOf(tx, companyId);
    const vendor = input.vendorId ? await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } }) : null;
    if (input.vendorId && !vendor) throw new LedgerError("That vendor doesn't exist.");
    const from = await payAccount(tx, companyId, input.paymentAccountId);
    const lines = await checkSpendLines(tx, companyId, input.lines);
    const project = await projectFor(tx, companyId, input.projectId);
    const total = lines.reduce((s, l) => s + l.amount, 0n);
    const label = vendor ? `Expense · ${vendor.displayName}` : "Expense";
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: input.memo || label,
      reference: input.reference || null,
      source: "expense",
      lines: expenseEntryLines(from.id, lines, label),
    });
    const exp = await tx.expense.create({
      data: {
        companyId,
        vendorId: vendor?.id ?? null,
        date: toLedgerDate(input.date),
        paymentAccountId: from.id,
        reference: input.reference || null,
        memo: input.memo || null,
        projectId: project?.id ?? null,
        total,
        journalEntryId: entry.id,
        createdById: actor.userId,
        lines: { create: lines.map((l, i) => ({ accountId: l.accountId, description: l.description || null, amount: l.amount, position: i })) },
      },
    });
    await audit(tx, companyId, actor, { action: "expense.create", entityType: "Expense", entityId: exp.id, summary: `Recorded expense of ${money(total, currency)}${vendor ? ` to ${vendor.displayName}` : ""}`, after: exp });
    return exp;
  });
}

export async function voidExpense(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const e = await tx.expense.findFirst({ where: { id, companyId } });
    if (!e) throw new LedgerError("Expense not found.");
    if (e.status === "VOID") throw new LedgerError("This expense is already void.");
    await reverseEntryTx(tx, companyId, actor, e.journalEntryId, { memo: "Void of expense" });
    const after = await tx.expense.update({ where: { id: e.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "expense.void", entityType: "Expense", entityId: e.id, summary: "Voided an expense", before: { status: e.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- reporting

/** Unpaid invoices (or bills) grouped by contact and age, as of a date. */
export async function receivablesAging(companyId: string) {
  return db.invoice.findMany({
    where: { companyId, status: "POSTED" },
    include: { customer: { select: { id: true, displayName: true } } },
    orderBy: { dueDate: "asc" },
  }).then((rows) => rows.filter((r) => r.amountPaid < r.total));
}

export async function payablesAging(companyId: string) {
  return db.bill.findMany({
    where: { companyId, status: "POSTED" },
    include: { vendor: { select: { id: true, displayName: true } } },
    orderBy: { dueDate: "asc" },
  }).then((rows) => rows.filter((r) => r.amountPaid < r.total));
}
