// Estimates, sales receipts, credit notes and refunds, customer statements and late fees.
import type { EstimateStatus } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx, type Tags } from "../ledger/service";
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";
import { exchangeLine, homeRelief, toHome } from "../fx";
import { valueAtAverage } from "../inventory/calc";
import { addDays, documentTotals, invoiceEntryLines, taxAmount, validateApplications, type OpenDoc } from "./calc";
import { applyToInvoice, createInvoiceTx, payAccount } from "./service";
import {
  activeAccount,
  cogsLines,
  DEPOSIT_DETAIL_TYPES,
  ensureAccount,
  fxAccount,
  homeLines,
  money,
  priceSalesLines,
  rateFor,
  stockIn,
  stockOut,
  stockUndoIn,
  systemAccount,
  type PricedSalesLine,
  type SalesLineInput,
} from "./shared";

const lineRows = (priced: PricedSalesLine[]) => priced.map((l) => ({
  itemId: l.itemId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice,
  amount: l.amount, accountId: l.accountId, taxRateId: l.taxRateId, taxAmount: l.taxAmount, position: l.position,
}));

async function nextNumber(tx: Tx, companyId: string, field: "nextEstimateNumber" | "nextReceiptNumber" | "nextCreditNoteNumber" | "nextPoNumber", prefix: string) {
  const c = await tx.company.update({ where: { id: companyId }, data: { [field]: { increment: 1 } } });
  return `${prefix}${c[field] - 1}`;
}
export { nextNumber as nextDocNumber };

// ================================================================ estimates

export interface EstimateInput {
  customerId: string;
  date: Date;
  expiryDate?: Date | null;
  memo?: string | null;
  lines: SalesLineInput[];
}

export async function createEstimate(companyId: string, actor: Actor, input: EstimateInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
    if (!customer) throw new LedgerError("Choose a customer.");
    if (!customer.isActive) throw new LedgerError(`${customer.displayName} is inactive.`);
    if (input.expiryDate && toLedgerDate(input.expiryDate) < toLedgerDate(input.date)) throw new LedgerError("The expiry date can't be before the estimate date.");
    const priced = await priceSalesLines(tx, companyId, input.lines, "estimate");
    const totals = documentTotals(priced);
    if (totals.total <= 0n) throw new LedgerError("An estimate needs a total above zero.");
    const number = await nextNumber(tx, companyId, "nextEstimateNumber", "EST-");
    const est = await tx.estimate.create({
      data: {
        companyId, number, customerId: customer.id, date: toLedgerDate(input.date),
        expiryDate: input.expiryDate ? toLedgerDate(input.expiryDate) : null, memo: input.memo || null,
        currency: customer.currency ?? home, ...totals, createdById: actor.userId,
        lines: { create: lineRows(priced) },
      },
    });
    await audit(tx, companyId, actor, { action: "estimate.create", entityType: "Estimate", entityId: est.id, summary: `Created estimate ${number} for ${customer.displayName}, ${money(totals.total, est.currency)}`, after: est });
    return est;
  });
}

export async function setEstimateStatus(companyId: string, actor: Actor, id: string, status: Exclude<EstimateStatus, "INVOICED">) {
  return db.$transaction(async (tx) => {
    const est = await tx.estimate.findFirst({ where: { id, companyId } });
    if (!est) throw new LedgerError("Estimate not found.");
    if (est.status === "INVOICED") throw new LedgerError("This estimate has been invoiced. Void the invoice to change it.");
    const after = await tx.estimate.update({ where: { id }, data: { status } });
    await audit(tx, companyId, actor, { action: "estimate.status", entityType: "Estimate", entityId: id, summary: `Marked estimate ${est.number} ${status.toLowerCase()}`, before: { status: est.status }, after: { status } });
    return after;
  });
}

/** Turn an estimate into an invoice dated `date`, copying every line. */
export async function invoiceEstimate(companyId: string, actor: Actor, id: string, date: Date) {
  return db.$transaction(async (tx) => {
    const est = await tx.estimate.findFirst({ where: { id, companyId }, include: { lines: { orderBy: { position: "asc" } } } });
    if (!est) throw new LedgerError("Estimate not found.");
    if (est.status === "INVOICED") throw new LedgerError("This estimate has already been invoiced.");
    if (est.status === "DECLINED") throw new LedgerError("This estimate was declined. Mark it accepted first.");
    const inv = await createInvoiceTx(tx, companyId, actor, {
      customerId: est.customerId,
      date,
      memo: est.memo,
      lines: est.lines.map((l) => ({ itemId: l.itemId, accountId: l.accountId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, taxRateId: l.taxRateId })),
    });
    await tx.estimate.update({ where: { id }, data: { status: "INVOICED", invoiceId: inv.id } });
    await audit(tx, companyId, actor, { action: "estimate.invoice", entityType: "Estimate", entityId: id, summary: `Invoiced estimate ${est.number} as ${inv.number}`, after: { invoiceId: inv.id } });
    return inv;
  });
}

// ================================================================ sales receipts

export interface SalesReceiptInput {
  customerId?: string | null;
  date: Date;
  depositAccountId: string;
  method?: string | null;
  reference?: string | null;
  memo?: string | null;
  classId?: string | null;
  locationId?: string | null;
  lines: SalesLineInput[];
}

/** A sale paid there and then, in the company's currency: bank up, income and tax recorded, stock out. */
export async function createSalesReceipt(companyId: string, actor: Actor, input: SalesReceiptInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const customer = input.customerId ? await tx.customer.findFirst({ where: { id: input.customerId, companyId } }) : null;
    if (input.customerId && !customer) throw new LedgerError("That customer doesn't exist.");
    if (customer?.currency) throw new LedgerError(`${customer.displayName} is billed in ${customer.currency}. Sales receipts are in your own currency: use an invoice and payment instead.`);
    const deposit = await activeAccount(tx, companyId, input.depositAccountId, "an account to deposit to");
    if (deposit.type !== "ASSET" || !DEPOSIT_DETAIL_TYPES.includes(deposit.detailType)) throw new LedgerError("Deposit sales into a bank or cash account.");
    const priced = await priceSalesLines(tx, companyId, input.lines, "sales receipt");
    const totals = documentTotals(priced);
    const number = await nextNumber(tx, companyId, "nextReceiptNumber", "SR-");
    const costs: bigint[] = [];
    for (const l of priced) costs.push(l.item?.type === "INVENTORY" ? await stockOut(tx, l.item, l.quantity) : 0n);
    const label = `Sales receipt ${number}${customer ? ` · ${customer.displayName}` : ""}`;
    const tags: Tags = { classId: input.classId || null, locationId: input.locationId || null };
    // Same shape as an invoice, with the bank in place of receivables.
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date, memo: label, reference: number, source: "sales receipt", tags,
      lines: [
        ...invoiceEntryLines(deposit.id, homeLines(priced, 1n, home, home), label),
        ...cogsLines(priced.flatMap((l, i) => (l.item && costs[i] > 0n ? [{ item: l.item, cost: costs[i] }] : [])), number),
      ],
    });
    const r = await tx.salesReceipt.create({
      data: {
        companyId, number, customerId: customer?.id ?? null, date: toLedgerDate(input.date), depositAccountId: deposit.id,
        method: input.method || null, reference: input.reference || null, memo: input.memo || null, ...totals,
        classId: tags.classId, locationId: tags.locationId, journalEntryId: entry.id, createdById: actor.userId,
        lines: { create: lineRows(priced).map((l, i) => ({ ...l, costAmount: costs[i] })) },
      },
    });
    await audit(tx, companyId, actor, { action: "salesreceipt.create", entityType: "SalesReceipt", entityId: r.id, summary: `Recorded sales receipt ${number}, ${money(totals.total, home)}`, after: r });
    return r;
  });
}

export async function voidSalesReceipt(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const r = await tx.salesReceipt.findFirst({ where: { id, companyId }, include: { lines: { include: { item: true } } } });
    if (!r) throw new LedgerError("Sales receipt not found.");
    if (r.status === "VOID") throw new LedgerError("This sales receipt is already void.");
    await reverseEntryTx(tx, companyId, actor, r.journalEntryId, { memo: `Void of sales receipt ${r.number}` });
    for (const l of r.lines) if (l.item?.type === "INVENTORY") await stockIn(tx, l.item.id, l.quantity, l.costAmount);
    const after = await tx.salesReceipt.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "salesreceipt.void", entityType: "SalesReceipt", entityId: id, summary: `Voided sales receipt ${r.number}`, before: { status: r.status }, after: { status: "VOID" } });
    return after;
  });
}

// ================================================================ credit notes

export interface CreditNoteInput {
  customerId: string;
  date: Date;
  memo?: string | null;
  fxRate?: bigint | null;
  lines: SalesLineInput[];
}

/**
 * A credit note is an invoice in reverse: income and tax down, receivables down.
 * Inventory on it goes back into stock at the current average cost.
 */
export async function createCreditNote(companyId: string, actor: Actor, input: CreditNoteInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
    if (!customer) throw new LedgerError("Choose a customer.");
    const currency = customer.currency ?? home;
    const fxRate = await rateFor(tx, companyId, home, currency, input.date, input.fxRate);
    const priced = await priceSalesLines(tx, companyId, input.lines, "credit note");
    const totals = documentTotals(priced);
    const number = await nextNumber(tx, companyId, "nextCreditNoteNumber", "CN-");
    const costs: bigint[] = [];
    for (const l of priced) {
      if (l.item?.type !== "INVENTORY") { costs.push(0n); continue; }
      const it = await tx.item.findUniqueOrThrow({ where: { id: l.item.id } });
      const cost = valueAtAverage(it, l.quantity, it.purchaseCost);
      await stockIn(tx, it.id, l.quantity, cost);
      costs.push(cost);
    }
    const ar = await systemAccount(tx, companyId, "Accounts receivable");
    const homeParts = homeLines(priced, fxRate, currency, home);
    const homeTotal = documentTotals(homeParts).total;
    const label = `Credit note ${number} · ${customer.displayName}`;
    // The mirror image of an invoice's entry.
    const mirror = invoiceEntryLines(ar.id, homeParts, label).map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date, memo: label, reference: number, source: "credit note",
      lines: [...mirror, ...cogsLines(priced.flatMap((l, i) => (l.item && costs[i] > 0n ? [{ item: l.item, cost: costs[i] }] : [])), number, true)],
    });
    const cn = await tx.creditNote.create({
      data: {
        companyId, number, customerId: customer.id, date: toLedgerDate(input.date), memo: input.memo || null,
        currency, fxRate, ...totals, homeTotal, journalEntryId: entry.id, createdById: actor.userId,
        lines: { create: lineRows(priced).map((l, i) => ({ ...l, costAmount: costs[i] })) },
      },
    });
    await audit(tx, companyId, actor, { action: "creditnote.create", entityType: "CreditNote", entityId: cn.id, summary: `Issued credit note ${number} to ${customer.displayName}, ${money(totals.total, currency)}`, after: cn });
    return cn;
  });
}

export async function voidCreditNote(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const cn = await tx.creditNote.findFirst({ where: { id, companyId }, include: { lines: { include: { item: true } } } });
    if (!cn) throw new LedgerError("Credit note not found.");
    if (cn.status === "VOID") throw new LedgerError("This credit note is already void.");
    if (cn.amountUsed > 0n) throw new LedgerError("This credit note has been used. Remove it from invoices and void its refunds first.");
    await reverseEntryTx(tx, companyId, actor, cn.journalEntryId, { memo: `Void of credit note ${cn.number}` });
    for (const l of cn.lines) if (l.item?.type === "INVENTORY") await stockUndoIn(tx, l.item, l.quantity, l.costAmount);
    const after = await tx.creditNote.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "creditnote.void", entityType: "CreditNote", entityId: id, summary: `Voided credit note ${cn.number}`, before: { status: cn.status }, after: { status: "VOID" } });
    return after;
  });
}

async function takeCredit(tx: Tx, id: string, amount: bigint, home: bigint) {
  const n = await tx.$executeRaw`UPDATE "CreditNote" SET "amountUsed" = "amountUsed" + ${amount}, "homeUsed" = "homeUsed" + ${home}
    WHERE id = ${id} AND status = 'POSTED' AND "amountUsed" + ${amount} BETWEEN 0 AND total AND "homeUsed" + ${home} BETWEEN 0 AND "homeTotal"`;
  if (n !== 1) throw new LedgerError("That credit note changed while you were working. Reload and try again.");
}

/**
 * Use a credit note against open invoices of the same customer. No money moves; receivables
 * already went down when the note was issued. If the two documents have different rates, the
 * difference is posted as an exchange gain or loss.
 */
export async function applyCreditNote(companyId: string, actor: Actor, id: string, date: Date, applications: { docId: string; amount: bigint }[]) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const cn = await tx.creditNote.findFirst({ where: { id, companyId }, include: { customer: true } });
    if (!cn || cn.status !== "POSTED") throw new LedgerError("Credit note not found.");
    const available = cn.total - cn.amountUsed;
    const used = applications.filter((a) => a.amount !== 0n);
    const sum = used.reduce((s, a) => s + a.amount, 0n);
    if (sum > available) throw new LedgerError(`Only ${money(available, cn.currency)} of this credit is left.`);
    const invoices = await tx.invoice.findMany({ where: { companyId, customerId: cn.customerId, status: "POSTED", currency: cn.currency } });
    const byId = new Map(invoices.map((i) => [i.id, i]));
    const open = new Map<string, OpenDoc>(invoices.map((i) => [i.id, { id: i.id, label: `Invoice ${i.number}`, total: i.total, amountPaid: i.amountPaid }]));
    const apps = validateApplications(sum, used, open);
    const ar = await systemAccount(tx, companyId, "Accounts receivable");
    let creditPaid = cn.amountUsed, creditHomePaid = cn.homeUsed;
    const out = [];
    for (const a of apps) {
      const inv = byId.get(a.docId)!;
      const homeAmount = homeRelief({ total: inv.total, paid: inv.amountPaid, homeTotal: inv.homeTotal, homePaid: inv.homePaid, fxRate: inv.fxRate, currency: inv.currency }, a.amount, home);
      const creditHome = homeRelief({ total: cn.total, paid: creditPaid, homeTotal: cn.homeTotal, homePaid: creditHomePaid, fxRate: cn.fxRate, currency: cn.currency }, a.amount, home);
      creditPaid += a.amount; creditHomePaid += creditHome;
      let journalEntryId: string | null = null;
      // Invoice side wants AR down by homeAmount; credit side gave AR down by creditHome.
      const diff = creditHome - homeAmount;
      if (diff !== 0n) {
        const label = `Credit ${cn.number} on invoice ${inv.number}`;
        const fx = exchangeLine((await fxAccount(tx, companyId)).id, diff, "in", `Exchange difference · ${label}`)!;
        const arLine: LineInput = diff > 0n
          ? { accountId: ar.id, debit: diff, credit: 0n, description: label }
          : { accountId: ar.id, debit: 0n, credit: -diff, description: label };
        journalEntryId = (await postEntryTx(tx, companyId, actor, { date, memo: label, reference: cn.number, source: "credit note", lines: [arLine, fx] })).id;
      }
      await applyToInvoice(tx, inv.id, a.amount, homeAmount);
      await takeCredit(tx, cn.id, a.amount, creditHome);
      out.push(await tx.creditApplication.create({
        data: { creditNoteId: cn.id, invoiceId: inv.id, date: toLedgerDate(date), amount: a.amount, homeAmount, creditHome, journalEntryId, createdById: actor.userId },
      }));
    }
    await audit(tx, companyId, actor, { action: "creditnote.apply", entityType: "CreditNote", entityId: cn.id, summary: `Applied ${money(sum, cn.currency)} of credit note ${cn.number} to ${apps.length} invoice${apps.length === 1 ? "" : "s"}`, after: out });
    return out;
  });
}

/** Take a credit back off an invoice. */
export async function removeCreditApplication(companyId: string, actor: Actor, applicationId: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.creditApplication.findFirst({ where: { id: applicationId, creditNote: { companyId } }, include: { creditNote: true, invoice: true } });
    if (!a) throw new LedgerError("That credit isn't applied.");
    if (a.journalEntryId) await reverseEntryTx(tx, companyId, actor, a.journalEntryId, { memo: `Removed credit ${a.creditNote.number} from invoice ${a.invoice.number}` });
    await applyToInvoice(tx, a.invoiceId, -a.amount, -a.homeAmount);
    await takeCredit(tx, a.creditNoteId, -a.amount, -a.creditHome);
    await tx.creditApplication.delete({ where: { id: a.id } });
    await audit(tx, companyId, actor, { action: "creditnote.unapply", entityType: "CreditNote", entityId: a.creditNoteId, summary: `Removed credit ${a.creditNote.number} from invoice ${a.invoice.number}`, before: a });
  });
}

export interface RefundInput {
  creditNoteId: string;
  date: Date;
  amount: bigint;
  accountId: string;
  reference?: string | null;
  fxRate?: bigint | null;
}

/** Pay a credit note's balance back to the customer from the bank. */
export async function refundCreditNote(companyId: string, actor: Actor, input: RefundInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const cn = await tx.creditNote.findFirst({ where: { id: input.creditNoteId, companyId }, include: { customer: true } });
    if (!cn || cn.status !== "POSTED") throw new LedgerError("Credit note not found.");
    if (input.amount <= 0n) throw new LedgerError("Enter a refund above zero.");
    const left = cn.total - cn.amountUsed;
    if (input.amount > left) throw new LedgerError(`Only ${money(left, cn.currency)} of this credit is left to refund.`);
    const from = await payAccount(tx, companyId, input.accountId);
    const fxRate = await rateFor(tx, companyId, home, cn.currency, input.date, input.fxRate);
    const homeAmount = toHome(input.amount, fxRate, cn.currency, home);
    if (homeAmount <= 0n) throw new LedgerError("This refund is too small to record at that exchange rate.");
    const creditHome = homeRelief({ total: cn.total, paid: cn.amountUsed, homeTotal: cn.homeTotal, homePaid: cn.homeUsed, fxRate: cn.fxRate, currency: cn.currency }, input.amount, home);
    const ar = await systemAccount(tx, companyId, "Accounts receivable");
    const label = `Refund to ${cn.customer.displayName} · ${cn.number}`;
    const lines: LineInput[] = [
      { accountId: ar.id, debit: creditHome, credit: 0n, description: label },
      { accountId: from.id, debit: 0n, credit: homeAmount, description: label },
    ];
    const fx = exchangeLine((await fxAccount(tx, companyId)).id, homeAmount - creditHome, "out", `Exchange difference · ${label}`);
    const entry = await postEntryTx(tx, companyId, actor, { date: input.date, memo: label, reference: input.reference || cn.number, source: "refund", lines: fx ? [...lines, fx] : lines });
    await takeCredit(tx, cn.id, input.amount, creditHome);
    const r = await tx.customerRefund.create({
      data: { companyId, creditNoteId: cn.id, date: toLedgerDate(input.date), amount: input.amount, homeAmount: creditHome, fxRate, accountId: from.id, reference: input.reference || null, journalEntryId: entry.id, createdById: actor.userId },
    });
    await audit(tx, companyId, actor, { action: "refund.create", entityType: "CustomerRefund", entityId: r.id, summary: `Refunded ${money(input.amount, cn.currency)} to ${cn.customer.displayName}`, after: r });
    return r;
  });
}

export async function voidRefund(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const r = await tx.customerRefund.findFirst({ where: { id, companyId }, include: { creditNote: true } });
    if (!r) throw new LedgerError("Refund not found.");
    if (r.status === "VOID") throw new LedgerError("This refund is already void.");
    await reverseEntryTx(tx, companyId, actor, r.journalEntryId, { memo: `Void of refund on ${r.creditNote.number}` });
    await takeCredit(tx, r.creditNoteId, -r.amount, -r.homeAmount);
    await tx.customerRefund.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "refund.void", entityType: "CustomerRefund", entityId: id, summary: `Voided a refund on ${r.creditNote.number}`, before: { status: r.status }, after: { status: "VOID" } });
  });
}

// ================================================================ customer statements

export interface StatementLine { date: Date; kind: string; number: string; href: string; charge: bigint; credit: bigint; balance: bigint }

/**
 * Everything that moved a customer's balance between two dates, in the customer's currency,
 * with the balance brought forward and what is still open at the end.
 */
export async function customerStatement(companyId: string, customerId: string, from: Date, to: Date) {
  const customer = await db.customer.findFirst({ where: { id: customerId, companyId } });
  if (!customer) return null;
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const currency = customer.currency ?? company.currency;
  const [invoices, payments, credits, refunds] = await Promise.all([
    db.invoice.findMany({ where: { companyId, customerId, status: "POSTED", date: { lte: to } } }),
    db.payment.findMany({ where: { companyId, customerId, status: "POSTED", date: { lte: to } } }),
    db.creditNote.findMany({ where: { companyId, customerId, status: "POSTED", date: { lte: to } } }),
    db.customerRefund.findMany({ where: { companyId, creditNote: { customerId }, status: "POSTED", date: { lte: to } }, include: { creditNote: true } }),
  ]);
  type Move = Omit<StatementLine, "balance">;
  const moves: Move[] = [
    ...invoices.map((i) => ({ date: i.date, kind: "Invoice", number: i.number, href: `/sales/invoices/${i.id}`, charge: i.total, credit: 0n })),
    ...payments.map((p) => ({ date: p.date, kind: "Payment", number: p.reference ?? "", href: `/sales/payments/${p.id}`, charge: 0n, credit: p.amount })),
    ...credits.map((c) => ({ date: c.date, kind: "Credit note", number: c.number, href: `/sales/credits/${c.id}`, charge: 0n, credit: c.total })),
    ...refunds.map((r) => ({ date: r.date, kind: "Refund", number: r.creditNote.number, href: `/sales/credits/${r.creditNoteId}`, charge: r.amount, credit: 0n })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime() || a.kind.localeCompare(b.kind));
  const start = toLedgerDate(from);
  const opening = moves.filter((m) => m.date < start).reduce((s, m) => s + m.charge - m.credit, 0n);
  let bal = opening;
  const lines: StatementLine[] = moves.filter((m) => m.date >= start).map((m) => {
    bal += m.charge - m.credit;
    return { ...m, balance: bal };
  });
  const closing = opening + lines.reduce((s, l) => s + l.charge - l.credit, 0n);
  const open = invoices.filter((i) => i.amountPaid < i.total).map((i) => ({ id: i.id, number: i.number, date: i.date, dueDate: i.dueDate, open: i.total - i.amountPaid }));
  return { customer, currency, from: start, to: toLedgerDate(to), opening, lines, closing, open };
}

// ================================================================ late fees

export interface LateFeeSettings { type: "FIXED" | "PERCENT" | null; amount?: bigint | null; bps?: number | null; graceDays: number; accountId?: string | null; auto: boolean }

export async function saveLateFeeSettings(companyId: string, actor: Actor, s: LateFeeSettings) {
  return db.$transaction(async (tx) => {
    if (s.type === "FIXED" && (!s.amount || s.amount <= 0n)) throw new LedgerError("Enter the late fee amount.");
    if (s.type === "PERCENT" && (!s.bps || s.bps <= 0 || s.bps > 10000)) throw new LedgerError("Enter the late fee as a percentage above 0.");
    if (s.graceDays < 0 || s.graceDays > 365) throw new LedgerError("Grace days must be between 0 and 365.");
    let accountId = s.accountId || null;
    if (s.type) {
      const acct = accountId
        ? await activeAccount(tx, companyId, accountId, "an income account")
        : await ensureAccount(tx, companyId, { detailType: "Late fee income", type: "INCOME", code: "4910", name: "Late fee income" });
      if (acct.type !== "INCOME") throw new LedgerError("Late fees must go to an income account.");
      accountId = acct.id;
    }
    const data = {
      lateFeeType: s.type, lateFeeAmount: s.type === "FIXED" ? s.amount ?? null : null, lateFeeBps: s.type === "PERCENT" ? s.bps ?? null : null,
      lateFeeGraceDays: s.graceDays, lateFeeAccountId: accountId, lateFeeAuto: !!s.type && s.auto,
    };
    const before = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    await tx.company.update({ where: { id: companyId }, data });
    await audit(tx, companyId, actor, { action: "company.latefees", entityType: "Company", entityId: companyId, summary: s.type ? "Turned on late fees" : "Turned off late fees", before: { lateFeeType: before.lateFeeType }, after: data });
  });
}

/** The fee for one overdue invoice under the company's settings (in the invoice's currency). */
export function lateFeeFor(c: { lateFeeType: string | null; lateFeeAmount: bigint | null; lateFeeBps: number | null }, open: bigint, home: string, currency: string, fxRate: bigint): bigint {
  if (c.lateFeeType === "PERCENT" && c.lateFeeBps) return taxAmount(open, c.lateFeeBps);
  if (c.lateFeeType === "FIXED" && c.lateFeeAmount) {
    if (currency === home) return c.lateFeeAmount;
    // A fixed fee is set in the company's currency: convert it to the invoice's.
    const back = toHome(c.lateFeeAmount, (100_000_000n * 100_000_000n) / fxRate, home, currency);
    return back;
  }
  return 0n;
}

/** Overdue invoices past the grace period that have no late fee yet. */
export async function lateFeeCandidates(companyId: string, today: Date) {
  const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  if (!c.lateFeeType) return [];
  const cutoff = addDays(today, -c.lateFeeGraceDays - 1);
  const rows = await db.invoice.findMany({
    where: { companyId, status: "POSTED", dueDate: { lte: cutoff }, lateFee: null, lateFeeForId: null },
    include: { customer: { select: { displayName: true, isActive: true } } },
    orderBy: { dueDate: "asc" },
  });
  return rows.filter((r) => r.amountPaid < r.total && r.customer.isActive).map((r) => ({
    ...r, open: r.total - r.amountPaid, fee: lateFeeFor(c, r.total - r.amountPaid, c.currency, r.currency, r.fxRate),
  })).filter((r) => r.fee > 0n);
}

/** Charge a late fee on each chosen invoice as its own small invoice, due now. */
export async function chargeLateFees(companyId: string, actor: Actor, invoiceIds: string[], today: Date) {
  const candidates = await lateFeeCandidates(companyId, today);
  const chosen = candidates.filter((c) => invoiceIds.includes(c.id));
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const made = [];
  for (const c of chosen) {
    made.push(await db.$transaction((tx) => createInvoiceTx(tx, companyId, actor, {
      customerId: c.customerId,
      date: today,
      dueDate: today,
      memo: `Late fee on invoice ${c.number}, due ${c.dueDate.toISOString().slice(0, 10)}.`,
      fxRate: c.fxRate,
      lateFeeForId: c.id,
      lines: [{ accountId: company.lateFeeAccountId, description: `Late fee · invoice ${c.number}`, quantity: 1000n, unitPrice: c.fee }],
    })));
  }
  return made;
}

