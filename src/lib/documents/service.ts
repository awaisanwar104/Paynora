// Sales and expense documents. Each posts exactly one journal entry, in the same transaction,
// through the ledger service. Voiding reverses that entry; documents are never edited.
//
// Part 5: documents can be in a contact's own currency (the books stay in the company's), carry a
// class and location, and move stock for inventory items.
import type { ItemType, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx, type Tags } from "../ledger/service";
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";
import { exchangeLine, homeRelief, toHome } from "../fx";
import {
  addDays,
  billEntryLines,
  billPaymentEntryLines,
  documentTotals,
  expenseEntryLines,
  invoiceEntryLines,
  paymentEntryLines,
  validateApplications,
  type AccountAmount,
  type OpenDoc,
} from "./calc";
import {
  activeAccount,
  assertSpendAccount,
  cogsLines,
  DEPOSIT_DETAIL_TYPES,
  fxAccount,
  homeLines,
  money,
  PAYMENT_DETAIL_TYPES,
  priceSalesLines,
  projectFor,
  rateFor,
  stockIn,
  stockOut,
  stockUndoIn,
  systemAccount,
  type SalesLineInput,
} from "./shared";

export { DEPOSIT_DETAIL_TYPES, PAYMENT_DETAIL_TYPES };

// ---------------------------------------------------------------- contacts

export interface ContactInput {
  displayName: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  terms?: number | null;
  notes?: string | null;
  currency?: string | null;
  isActive?: boolean;
}

/** null when it's the company's own currency, so "same as company" is stored one way. */
function contactCurrency(home: string, c: string | null | undefined): string | null {
  const v = (c ?? "").trim().toUpperCase();
  if (!v || v === home) return null;
  if (!/^[A-Z]{3}$/.test(v)) throw new LedgerError("Choose a currency.");
  return v;
}

export async function saveCustomer(companyId: string, actor: Actor, input: ContactInput, id?: string) {
  return db.$transaction(async (tx) => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const clash = await tx.customer.findFirst({ where: { companyId, displayName: input.displayName, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a customer called "${input.displayName}".`);
    const { address, currency, ...rest } = input;
    const data = { ...rest, billingAddress: address, ...(currency !== undefined ? { currency: contactCurrency(company.currency, currency) } : {}) };
    if (!id) {
      const c = await tx.customer.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "customer.create", entityType: "Customer", entityId: c.id, summary: `Added customer ${c.displayName}`, after: c });
      return c;
    }
    const before = await tx.customer.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Customer not found.");
    if (data.currency !== undefined && data.currency !== before.currency) {
      const used = await tx.invoice.count({ where: { customerId: id } }) + await tx.creditNote.count({ where: { customerId: id } }) + await tx.estimate.count({ where: { customerId: id } });
      if (used > 0) throw new LedgerError("This customer already has documents, so their currency can't change. Add a new customer for the other currency.");
    }
    const after = await tx.customer.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "customer.update", entityType: "Customer", entityId: id, summary: `Updated customer ${after.displayName}`, before, after });
    return after;
  });
}

export async function saveVendor(companyId: string, actor: Actor, input: ContactInput, id?: string) {
  return db.$transaction(async (tx) => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const clash = await tx.vendor.findFirst({ where: { companyId, displayName: input.displayName, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a vendor called "${input.displayName}".`);
    const { currency, ...rest } = input;
    const data = { ...rest, ...(currency !== undefined ? { currency: contactCurrency(company.currency, currency) } : {}) };
    if (!id) {
      const v = await tx.vendor.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "vendor.create", entityType: "Vendor", entityId: v.id, summary: `Added vendor ${v.displayName}`, after: v });
      return v;
    }
    const before = await tx.vendor.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Vendor not found.");
    if (data.currency !== undefined && data.currency !== before.currency) {
      const used = await tx.bill.count({ where: { vendorId: id } }) + await tx.vendorCredit.count({ where: { vendorId: id } }) + await tx.purchaseOrder.count({ where: { vendorId: id } });
      if (used > 0) throw new LedgerError("This vendor already has documents, so their currency can't change. Add a new vendor for the other currency.");
    }
    const after = await tx.vendor.update({ where: { id }, data });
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
  assetAccountId?: string | null;
  reorderPoint?: bigint | null;
  taxable: boolean;
  isActive?: boolean;
}

export async function saveItem(companyId: string, actor: Actor, input: ItemInput, id?: string) {
  return db.$transaction(async (tx) => {
    const clash = await tx.item.findFirst({ where: { companyId, name: input.name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a product or service called "${input.name}".`);
    const inc = await activeAccount(tx, companyId, input.incomeAccountId, "an income account");
    if (inc.type !== "INCOME") throw new LedgerError("The income account must be an income account.");
    const data: ItemInput = { ...input };
    if (input.type === "INVENTORY") {
      if (!input.assetAccountId) throw new LedgerError("Choose the inventory asset account for this product.");
      const asset = await activeAccount(tx, companyId, input.assetAccountId, "an inventory account");
      if (asset.type !== "ASSET" || ["Accounts receivable", ...DEPOSIT_DETAIL_TYPES].includes(asset.detailType)) {
        throw new LedgerError("The inventory account must be an asset account such as Inventory.");
      }
      if (!input.expenseAccountId) throw new LedgerError("Choose the cost of goods sold account for this product.");
      const cogs = await activeAccount(tx, companyId, input.expenseAccountId, "a cost of goods sold account");
      if (cogs.type !== "EXPENSE") throw new LedgerError("Cost of goods sold must be an expense account.");
      if (input.reorderPoint != null && input.reorderPoint < 0n) throw new LedgerError("The reorder point can't be negative.");
    } else {
      if (input.expenseAccountId) assertSpendAccount(await activeAccount(tx, companyId, input.expenseAccountId, "an expense account"));
      data.assetAccountId = null;
      data.reorderPoint = null;
    }
    if (!id) {
      const it = await tx.item.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "item.create", entityType: "Item", entityId: it.id, summary: `Added product/service ${it.name}`, after: it });
      return it;
    }
    const before = await tx.item.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Product or service not found.");
    if (before.type === "INVENTORY" && input.type !== "INVENTORY" && (before.qtyOnHand !== 0n || before.stockValue !== 0n)) {
      throw new LedgerError("This product still has stock. Adjust it to zero before it stops being tracked.");
    }
    if (before.type === "INVENTORY" && input.assetAccountId !== before.assetAccountId && before.stockValue !== 0n) {
      throw new LedgerError("The inventory account can't change while there's stock on hand.");
    }
    const after = await tx.item.update({ where: { id }, data });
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

export type InvoiceLineInput = SalesLineInput;

export interface InvoiceInput {
  customerId: string;
  date: Date;
  dueDate?: Date | null;
  memo?: string | null;
  projectId?: string | null;
  classId?: string | null;
  locationId?: string | null;
  fxRate?: bigint | null; // typed on the form; else the saved rate for the date
  lines: InvoiceLineInput[];
  // Set by other services, not forms:
  lateFeeForId?: string | null;
  recurringId?: string | null;
}

export async function createInvoice(companyId: string, actor: Actor, input: InvoiceInput) {
  return db.$transaction((tx) => createInvoiceTx(tx, companyId, actor, input));
}

/** Create an invoice inside a caller's transaction (billing time, estimates, recurring, late fees). */
export async function createInvoiceTx(tx: Tx, companyId: string, actor: Actor, input: InvoiceInput) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
  const home = company.currency;
  const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
  if (!customer) throw new LedgerError("Choose a customer.");
  if (!customer.isActive) throw new LedgerError(`${customer.displayName} is inactive.`);
  const project = await projectFor(tx, companyId, input.projectId, customer.id);
  const currency = customer.currency ?? home;
  const fxRate = await rateFor(tx, companyId, home, currency, input.date, input.fxRate);

  const priced = await priceSalesLines(tx, companyId, input.lines, "invoice");
  const totals = documentTotals(priced);

  const updated = await tx.company.update({
    where: { id: companyId },
    data: { nextInvoiceNumber: { increment: 1 } },
    select: { nextInvoiceNumber: true, invoicePrefix: true },
  });
  const number = `${updated.invoicePrefix}${updated.nextInvoiceNumber - 1}`;
  const label = `Invoice ${number} · ${customer.displayName}`;

  // Inventory leaves stock at average cost.
  const costs: bigint[] = [];
  for (const l of priced) costs.push(l.item?.type === "INVENTORY" ? await stockOut(tx, l.item, l.quantity) : 0n);

  const ar = await systemAccount(tx, companyId, "Accounts receivable");
  const homeParts = homeLines(priced, fxRate, currency, home);
  const homeTotal = documentTotals(homeParts).total;
  const tags: Tags = { classId: input.classId || null, locationId: input.locationId || null };
  const entry = await postEntryTx(tx, companyId, actor, {
    date: input.date,
    memo: label,
    reference: number,
    source: "invoice",
    tags,
    lines: [
      ...invoiceEntryLines(ar.id, homeParts, label),
      ...cogsLines(priced.flatMap((l, i) => (l.item && costs[i] > 0n ? [{ item: l.item, cost: costs[i] }] : [])), number),
    ],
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
      classId: tags.classId,
      locationId: tags.locationId,
      lateFeeForId: input.lateFeeForId ?? null,
      recurringId: input.recurringId ?? null,
      ...totals,
      currency,
      fxRate,
      homeTotal,
      journalEntryId: entry.id,
      createdById: actor.userId,
      lines: {
        create: priced.map((l, i) => ({
          itemId: l.itemId,
          description: l.description,
          quantity: quantityDecimal(l.quantity),
          unitPrice: l.unitPrice,
          amount: l.amount,
          accountId: l.accountId,
          taxRateId: l.taxRateId,
          taxAmount: l.taxAmount,
          costAmount: costs[i],
          position: l.position,
        })),
      },
    },
  });
  await audit(tx, companyId, actor, {
    action: "invoice.create",
    entityType: "Invoice",
    entityId: invoice.id,
    summary: `Created invoice ${number} for ${customer.displayName}, ${money(totals.total, currency)}`,
    after: invoice,
  });
  return invoice;
}

export function quantityDecimal(milli: bigint): Prisma.Decimal | string {
  const whole = milli / 1000n;
  const frac = (milli % 1000n).toString().padStart(3, "0");
  return `${whole}.${frac}`;
}

export function decimalToMilli(q: { toString(): string }): bigint {
  const [w, f = ""] = q.toString().split(".");
  return BigInt(w) * 1000n + BigInt((f + "000").slice(0, 3));
}

export async function voidInvoice(companyId: string, actor: Actor, invoiceId: string) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, companyId }, include: { lines: { include: { item: true } }, estimate: true } });
    if (!inv) throw new LedgerError("Invoice not found.");
    if (inv.status === "VOID") throw new LedgerError("This invoice is already void.");
    if (inv.amountPaid > 0n) throw new LedgerError("This invoice has payments or credits applied. Void the payments and remove the credits first.");
    await reverseEntryTx(tx, companyId, actor, inv.journalEntryId, { memo: `Void of invoice ${inv.number}` });
    // Stock sold on this invoice goes back at the cost it left at.
    for (const l of inv.lines) if (l.item?.type === "INVENTORY") await stockIn(tx, l.item.id, decimalToMilli(l.quantity), l.costAmount);
    const after = await tx.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
    // Time billed on this invoice can be billed again, and an estimate can be invoiced again.
    await tx.timeEntry.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
    if (inv.estimate) await tx.estimate.update({ where: { id: inv.estimate.id }, data: { invoiceId: null, status: "ACCEPTED" } });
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
  fxRate?: bigint | null;
  applications: ApplicationInput[];
}

export async function receivePayment(companyId: string, actor: Actor, input: PaymentInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
    if (!customer) throw new LedgerError("Choose a customer.");
    const currency = customer.currency ?? home;
    const deposit = await activeAccount(tx, companyId, input.depositAccountId, "an account to deposit to");
    if (deposit.type !== "ASSET" || !DEPOSIT_DETAIL_TYPES.includes(deposit.detailType)) {
      throw new LedgerError("Deposit payments into a bank or cash account.");
    }
    const fxRate = await rateFor(tx, companyId, home, currency, input.date, input.fxRate);
    const invoices = await tx.invoice.findMany({ where: { companyId, customerId: customer.id, status: "POSTED" } });
    const byId = new Map(invoices.map((i) => [i.id, i]));
    const open = new Map<string, OpenDoc>(invoices.map((i) => [i.id, { id: i.id, label: `Invoice ${i.number}`, total: i.total, amountPaid: i.amountPaid }]));
    const apps = validateApplications(input.amount, input.applications, open).map((a) => {
      const inv = byId.get(a.docId)!;
      return { ...a, homeAmount: homeRelief({ total: inv.total, paid: inv.amountPaid, homeTotal: inv.homeTotal, homePaid: inv.homePaid, fxRate: inv.fxRate, currency: inv.currency }, a.amount, home) };
    });
    const homeAmount = toHome(input.amount, fxRate, currency, home);
    if (homeAmount <= 0n) throw new LedgerError("This payment is too small to record at that exchange rate.");
    const relieved = apps.reduce((s, a) => s + a.homeAmount, 0n);
    const ar = await systemAccount(tx, companyId, "Accounts receivable");
    const label = `Payment from ${customer.displayName}`;
    const lines: LineInput[] = [
      { accountId: deposit.id, debit: homeAmount, credit: 0n, description: label },
      { accountId: ar.id, debit: 0n, credit: relieved, description: label },
    ];
    const fx = exchangeLine((await fxAccount(tx, companyId)).id, homeAmount - relieved, "in", `Exchange difference · ${label}`);
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: label,
      reference: input.reference || null,
      source: "payment",
      lines: fx ? [...lines, fx] : paymentEntryLines(deposit.id, ar.id, homeAmount, label),
    });
    for (const a of apps) await applyToInvoice(tx, a.docId, a.amount, a.homeAmount);
    const payment = await tx.payment.create({
      data: {
        companyId,
        customerId: customer.id,
        date: toLedgerDate(input.date),
        amount: input.amount,
        currency,
        fxRate,
        homeAmount,
        depositAccountId: deposit.id,
        method: input.method || null,
        reference: input.reference || null,
        memo: input.memo || null,
        journalEntryId: entry.id,
        createdById: actor.userId,
        applications: { create: apps.map((a) => ({ invoiceId: a.docId, amount: a.amount, homeAmount: a.homeAmount })) },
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

/** Add to an invoice's paid amounts; the WHERE clause makes over-payment impossible even under concurrency. */
export async function applyToInvoice(tx: Tx, invoiceId: string, amount: bigint, homeAmount: bigint) {
  const n = await tx.$executeRaw`UPDATE "Invoice" SET "amountPaid" = "amountPaid" + ${amount}, "homePaid" = "homePaid" + ${homeAmount}
    WHERE id = ${invoiceId} AND status = 'POSTED' AND "amountPaid" + ${amount} <= total AND "amountPaid" + ${amount} >= 0
      AND "homePaid" + ${homeAmount} <= "homeTotal" AND "homePaid" + ${homeAmount} >= 0`;
  if (n !== 1) throw new LedgerError("That invoice changed while you were working. Reload and try again.");
}

export async function voidPayment(companyId: string, actor: Actor, paymentId: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findFirst({ where: { id: paymentId, companyId }, include: { applications: true, customer: true } });
    if (!p) throw new LedgerError("Payment not found.");
    if (p.status === "VOID") throw new LedgerError("This payment is already void.");
    await reverseEntryTx(tx, companyId, actor, p.journalEntryId, { memo: `Void of payment from ${p.customer.displayName}` });
    for (const a of p.applications) await applyToInvoice(tx, a.invoiceId, -a.amount, -a.homeAmount);
    const after = await tx.payment.update({ where: { id: p.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "payment.void", entityType: "Payment", entityId: p.id, summary: `Voided payment from ${p.customer.displayName}`, before: { status: p.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- spending lines (bills, expenses)

export interface SpendLine extends AccountAmount {
  itemId?: string | null; // a product bought: inventory goes into stock
  quantity?: bigint | null; // thousandths
}

interface CheckedSpendLine extends SpendLine {
  item: { id: string; name: string; type: ItemType } | null;
}

async function checkSpendLines(tx: Tx, companyId: string, lines: SpendLine[]): Promise<CheckedSpendLine[]> {
  const used = lines.filter((l) => l.accountId || l.itemId || l.amount !== 0n);
  if (used.length === 0) throw new LedgerError("Add at least one line.");
  const out: CheckedSpendLine[] = [];
  for (const [i, l] of used.entries()) {
    const n = i + 1;
    if (l.amount < 0n) throw new LedgerError(`Line ${n}: amounts can't be negative.`);
    let accountId = l.accountId;
    let item: CheckedSpendLine["item"] = null;
    if (l.itemId) {
      const it = await tx.item.findFirst({ where: { id: l.itemId, companyId } });
      if (!it) throw new LedgerError(`Line ${n}: that product doesn't exist.`);
      item = it;
      if (it.type === "INVENTORY") {
        if (!it.assetAccountId) throw new LedgerError(`Line ${n}: ${it.name} has no inventory account.`);
        if (!l.quantity || l.quantity <= 0n) throw new LedgerError(`Line ${n}: enter how many ${it.name} you bought.`);
        accountId = it.assetAccountId;
      } else {
        accountId = l.accountId || it.expenseAccountId || "";
        if (!accountId) throw new LedgerError(`Line ${n}: choose a category for ${it.name}.`);
      }
    }
    const account = await activeAccount(tx, companyId, accountId, `a category on line ${n}`);
    if (item?.type !== "INVENTORY") assertSpendAccount(account);
    out.push({ ...l, accountId, item, quantity: item?.type === "INVENTORY" ? l.quantity : l.quantity ?? null });
  }
  return out;
}

const spendLineData = (l: CheckedSpendLine, i: number) => ({
  accountId: l.accountId, description: l.description || null, amount: l.amount, position: i,
  itemId: l.item?.id ?? null, quantity: l.item ? l.quantity ?? null : null,
});

// ---------------------------------------------------------------- bills

export interface BillInput {
  vendorId: string;
  billNumber?: string | null;
  date: Date;
  dueDate?: Date | null;
  memo?: string | null;
  projectId?: string | null;
  classId?: string | null;
  locationId?: string | null;
  fxRate?: bigint | null;
  lines: SpendLine[];
  recurringId?: string | null;
}

export async function createBill(companyId: string, actor: Actor, input: BillInput) {
  return db.$transaction((tx) => createBillTx(tx, companyId, actor, input));
}

export async function createBillTx(tx: Tx, companyId: string, actor: Actor, input: BillInput) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
  const home = company.currency;
  const vendor = await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } });
  if (!vendor) throw new LedgerError("Choose a vendor.");
  if (!vendor.isActive) throw new LedgerError(`${vendor.displayName} is inactive.`);
  const currency = vendor.currency ?? home;
  const fxRate = await rateFor(tx, companyId, home, currency, input.date, input.fxRate);
  const lines = await checkSpendLines(tx, companyId, input.lines);
  const project = await projectFor(tx, companyId, input.projectId);
  const total = lines.reduce((s, l) => s + l.amount, 0n);
  const homeParts = lines.map((l) => ({ ...l, amount: toHome(l.amount, fxRate, currency, home) }));
  const homeTotal = homeParts.reduce((s, l) => s + l.amount, 0n);
  const ap = await systemAccount(tx, companyId, "Accounts payable");
  const label = `Bill${input.billNumber ? ` ${input.billNumber}` : ""} · ${vendor.displayName}`;
  const tags: Tags = { classId: input.classId || null, locationId: input.locationId || null };
  const entry = await postEntryTx(tx, companyId, actor, {
    date: input.date,
    memo: label,
    reference: input.billNumber || null,
    source: "bill",
    tags,
    lines: billEntryLines(ap.id, homeParts, label),
  });
  for (const l of homeParts) if (l.item?.type === "INVENTORY") await stockIn(tx, l.item.id, l.quantity!, l.amount);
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
      classId: tags.classId,
      locationId: tags.locationId,
      recurringId: input.recurringId ?? null,
      total,
      currency,
      fxRate,
      homeTotal,
      journalEntryId: entry.id,
      createdById: actor.userId,
      lines: { create: lines.map(spendLineData) },
    },
  });
  await audit(tx, companyId, actor, { action: "bill.create", entityType: "Bill", entityId: bill.id, summary: `Entered bill from ${vendor.displayName}, ${money(total, currency)}`, after: bill });
  return bill;
}

export async function voidBill(companyId: string, actor: Actor, billId: string) {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findFirst({ where: { id: billId, companyId }, include: { vendor: true, lines: { include: { item: true } }, purchaseOrder: true } });
    if (!bill) throw new LedgerError("Bill not found.");
    if (bill.status === "VOID") throw new LedgerError("This bill is already void.");
    if (bill.amountPaid > 0n) throw new LedgerError("This bill has payments or credits applied. Void the payments and remove the credits first.");
    await reverseEntryTx(tx, companyId, actor, bill.journalEntryId, { memo: `Void of bill from ${bill.vendor.displayName}` });
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    for (const l of bill.lines) {
      if (l.item?.type === "INVENTORY" && l.quantity) await stockUndoIn(tx, l.item, l.quantity, toHome(l.amount, bill.fxRate, bill.currency, home));
    }
    const after = await tx.bill.update({ where: { id: bill.id }, data: { status: "VOID" } });
    if (bill.purchaseOrder) await tx.purchaseOrder.update({ where: { id: bill.purchaseOrder.id }, data: { billId: null, status: "OPEN" } });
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
  fxRate?: bigint | null;
  applications: ApplicationInput[];
}

export async function payAccount(tx: Tx, companyId: string, id: string) {
  const a = await activeAccount(tx, companyId, id, "the account it was paid from");
  if (!PAYMENT_DETAIL_TYPES.includes(a.detailType)) throw new LedgerError("Pay from a bank, cash or credit card account.");
  return a;
}

export async function payBills(companyId: string, actor: Actor, input: BillPaymentInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const vendor = await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } });
    if (!vendor) throw new LedgerError("Choose a vendor.");
    const currency = vendor.currency ?? home;
    const from = await payAccount(tx, companyId, input.paymentAccountId);
    const fxRate = await rateFor(tx, companyId, home, currency, input.date, input.fxRate);
    const bills = await tx.bill.findMany({ where: { companyId, vendorId: vendor.id, status: "POSTED" } });
    const byId = new Map(bills.map((b) => [b.id, b]));
    const open = new Map<string, OpenDoc>(bills.map((b) => [b.id, { id: b.id, label: `Bill ${b.billNumber ?? formatDay(b.date)}`, total: b.total, amountPaid: b.amountPaid }]));
    const apps = validateApplications(input.amount, input.applications, open).map((a) => {
      const b = byId.get(a.docId)!;
      return { ...a, homeAmount: homeRelief({ total: b.total, paid: b.amountPaid, homeTotal: b.homeTotal, homePaid: b.homePaid, fxRate: b.fxRate, currency: b.currency }, a.amount, home) };
    });
    const homeAmount = toHome(input.amount, fxRate, currency, home);
    if (homeAmount <= 0n) throw new LedgerError("This payment is too small to record at that exchange rate.");
    const relieved = apps.reduce((s, a) => s + a.homeAmount, 0n);
    const ap = await systemAccount(tx, companyId, "Accounts payable");
    const label = `Payment to ${vendor.displayName}`;
    const fx = exchangeLine((await fxAccount(tx, companyId)).id, homeAmount - relieved, "out", `Exchange difference · ${label}`);
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: label,
      reference: input.reference || null,
      source: "bill payment",
      lines: fx
        ? [
          { accountId: ap.id, debit: relieved, credit: 0n, description: label },
          { accountId: from.id, debit: 0n, credit: homeAmount, description: label },
          fx,
        ]
        : billPaymentEntryLines(ap.id, from.id, homeAmount, label),
    });
    for (const a of apps) await applyToBill(tx, a.docId, a.amount, a.homeAmount);
    const bp = await tx.billPayment.create({
      data: {
        companyId,
        vendorId: vendor.id,
        date: toLedgerDate(input.date),
        amount: input.amount,
        currency,
        fxRate,
        homeAmount,
        paymentAccountId: from.id,
        reference: input.reference || null,
        memo: input.memo || null,
        journalEntryId: entry.id,
        createdById: actor.userId,
        applications: { create: apps.map((a) => ({ billId: a.docId, amount: a.amount, homeAmount: a.homeAmount })) },
      },
    });
    await audit(tx, companyId, actor, { action: "billpayment.create", entityType: "BillPayment", entityId: bp.id, summary: `Paid ${money(input.amount, currency)} to ${vendor.displayName}`, after: { ...bp, applications: apps } });
    return bp;
  });
}

function formatDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

export async function applyToBill(tx: Tx, billId: string, amount: bigint, homeAmount: bigint) {
  const n = await tx.$executeRaw`UPDATE "Bill" SET "amountPaid" = "amountPaid" + ${amount}, "homePaid" = "homePaid" + ${homeAmount}
    WHERE id = ${billId} AND status = 'POSTED' AND "amountPaid" + ${amount} <= total AND "amountPaid" + ${amount} >= 0
      AND "homePaid" + ${homeAmount} <= "homeTotal" AND "homePaid" + ${homeAmount} >= 0`;
  if (n !== 1) throw new LedgerError("That bill changed while you were working. Reload and try again.");
}

export async function voidBillPayment(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.billPayment.findFirst({ where: { id, companyId }, include: { applications: true, vendor: true } });
    if (!p) throw new LedgerError("Payment not found.");
    if (p.status === "VOID") throw new LedgerError("This payment is already void.");
    await reverseEntryTx(tx, companyId, actor, p.journalEntryId, { memo: `Void of payment to ${p.vendor.displayName}` });
    for (const a of p.applications) await applyToBill(tx, a.billId, -a.amount, -a.homeAmount);
    const after = await tx.billPayment.update({ where: { id: p.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "billpayment.void", entityType: "BillPayment", entityId: p.id, summary: `Voided payment to ${p.vendor.displayName}`, before: { status: p.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- expenses (always in the company's currency)

export interface ExpenseInput {
  vendorId?: string | null;
  date: Date;
  paymentAccountId: string;
  reference?: string | null;
  memo?: string | null;
  projectId?: string | null;
  classId?: string | null;
  locationId?: string | null;
  lines: SpendLine[];
}

export async function createExpense(companyId: string, actor: Actor, input: ExpenseInput) {
  return db.$transaction(async (tx) => {
    const currency = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const vendor = input.vendorId ? await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } }) : null;
    if (input.vendorId && !vendor) throw new LedgerError("That vendor doesn't exist.");
    const from = await payAccount(tx, companyId, input.paymentAccountId);
    const lines = await checkSpendLines(tx, companyId, input.lines);
    const project = await projectFor(tx, companyId, input.projectId);
    const total = lines.reduce((s, l) => s + l.amount, 0n);
    const label = vendor ? `Expense · ${vendor.displayName}` : "Expense";
    const tags: Tags = { classId: input.classId || null, locationId: input.locationId || null };
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: input.memo || label,
      reference: input.reference || null,
      source: "expense",
      tags,
      lines: expenseEntryLines(from.id, lines, label),
    });
    for (const l of lines) if (l.item?.type === "INVENTORY") await stockIn(tx, l.item.id, l.quantity!, l.amount);
    const exp = await tx.expense.create({
      data: {
        companyId,
        vendorId: vendor?.id ?? null,
        date: toLedgerDate(input.date),
        paymentAccountId: from.id,
        reference: input.reference || null,
        memo: input.memo || null,
        projectId: project?.id ?? null,
        classId: tags.classId,
        locationId: tags.locationId,
        total,
        journalEntryId: entry.id,
        createdById: actor.userId,
        lines: { create: lines.map(spendLineData) },
      },
    });
    await audit(tx, companyId, actor, { action: "expense.create", entityType: "Expense", entityId: exp.id, summary: `Recorded expense of ${money(total, currency)}${vendor ? ` to ${vendor.displayName}` : ""}`, after: exp });
    return exp;
  });
}

export async function voidExpense(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const e = await tx.expense.findFirst({ where: { id, companyId }, include: { lines: { include: { item: true } } } });
    if (!e) throw new LedgerError("Expense not found.");
    if (e.status === "VOID") throw new LedgerError("This expense is already void.");
    await reverseEntryTx(tx, companyId, actor, e.journalEntryId, { memo: "Void of expense" });
    for (const l of e.lines) if (l.item?.type === "INVENTORY" && l.quantity) await stockUndoIn(tx, l.item, l.quantity, l.amount);
    const after = await tx.expense.update({ where: { id: e.id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "expense.void", entityType: "Expense", entityId: e.id, summary: "Voided an expense", before: { status: e.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- reporting

/** Unpaid invoices (or bills). Amounts are in each document's currency; home* fields are in the company's. */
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
