// Pure money maths and posting rules for sales and expense documents.
// No database access: every rule here is unit-tested in tests/documents-calc.test.ts.
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";

/** Round half away from zero when dividing a non-negative bigint. */
function divRound(n: bigint, d: bigint): bigint {
  return (n * 2n + d) / (2n * d);
}

/**
 * Parse a quantity ("2", "1.5", "0.125") into thousandths.
 * Returns null for empty input; throws for invalid, negative or >3 decimals.
 */
export function parseQuantity(input: string): bigint | null {
  const raw = input.replace(/[\s,]/g, "");
  if (raw === "") return null;
  const m = /^(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m) throw new LedgerError(`"${input}" is not a valid quantity`);
  const [, whole, frac = ""] = m;
  if (frac.length > 3) throw new LedgerError(`"${input}" has more than 3 decimal places`);
  return BigInt(whole) * 1000n + BigInt((frac + "000").slice(0, 3));
}

export function formatQuantity(milli: bigint): string {
  const whole = milli / 1000n;
  const frac = (milli % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** quantity (thousandths) × unit price (minor units), rounded to minor units. */
export function lineAmount(qtyMilli: bigint, unitPrice: bigint): bigint {
  if (qtyMilli < 0n || unitPrice < 0n) throw new LedgerError("Quantities and prices can't be negative.");
  return divRound(qtyMilli * unitPrice, 1000n);
}

/** Tax on an amount at a rate in basis points (825 = 8.25%), rounded per line. */
export function taxAmount(amount: bigint, rateBps: number): bigint {
  if (rateBps < 0 || rateBps > 10000 || !Number.isInteger(rateBps)) throw new LedgerError("Tax rate must be between 0% and 100%.");
  return divRound(amount * BigInt(rateBps), 10000n);
}

/** "8.25" → 825 basis points. */
export function parseRate(input: string): number {
  const raw = input.replace(/[\s%]/g, "");
  const m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(raw);
  if (!m) throw new LedgerError("Enter the rate as a percentage, like 8.25.");
  const bps = Number(m[1]) * 100 + Number(((m[2] ?? "") + "00").slice(0, 2));
  if (bps > 10000) throw new LedgerError("A tax rate can't be more than 100%.");
  return bps;
}

export function formatRate(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2).replace(/(\.\d)0$/, "$1")}%`;
}

export function addDays(d: Date, days: number): Date {
  const x = toLedgerDate(d);
  x.setUTCDate(x.getUTCDate() + days);
  return x;
}

// ---------------------------------------------------------------- invoices

export interface PricedLine {
  accountId: string; // income account
  amount: bigint;
  taxAccountId?: string | null;
  taxAmount: bigint;
}

export function documentTotals(lines: { amount: bigint; taxAmount?: bigint }[]) {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0n);
  const taxTotal = lines.reduce((s, l) => s + (l.taxAmount ?? 0n), 0n);
  return { subtotal, taxTotal, total: subtotal + taxTotal };
}

/** Add `amount` to the line for `accountId` on the given side, creating it if needed. */
function accumulate(out: LineInput[], accountId: string, side: "debit" | "credit", amount: bigint, description?: string) {
  if (amount === 0n) return;
  const found = out.find((l) => l.accountId === accountId && (side === "debit" ? l.credit === 0n : l.debit === 0n));
  if (found) found[side] += amount;
  else out.push({ accountId, debit: side === "debit" ? amount : 0n, credit: side === "credit" ? amount : 0n, description: description ?? null });
}

/** Invoice: debit receivables for the total; credit each income account and each tax account. */
export function invoiceEntryLines(arAccountId: string, lines: PricedLine[], label: string): LineInput[] {
  const { total } = documentTotals(lines);
  if (total <= 0n) throw new LedgerError("An invoice needs a total above zero.");
  const out: LineInput[] = [{ accountId: arAccountId, debit: total, credit: 0n, description: label }];
  for (const l of lines) accumulate(out, l.accountId, "credit", l.amount, label);
  for (const l of lines) {
    if (l.taxAmount > 0n) {
      if (!l.taxAccountId) throw new LedgerError("A taxed line needs a tax account.");
      accumulate(out, l.taxAccountId, "credit", l.taxAmount, `Sales tax · ${label}`);
    }
  }
  return out;
}

/** Customer payment: debit the bank it was deposited to, credit receivables. */
export function paymentEntryLines(depositAccountId: string, arAccountId: string, amount: bigint, label: string): LineInput[] {
  if (amount <= 0n) throw new LedgerError("A payment must be more than zero.");
  return [
    { accountId: depositAccountId, debit: amount, credit: 0n, description: label },
    { accountId: arAccountId, debit: 0n, credit: amount, description: label },
  ];
}

// ---------------------------------------------------------------- bills and expenses

export interface AccountAmount {
  accountId: string;
  amount: bigint;
  description?: string | null;
}

/** Bill: debit each expense (or asset) account, credit payables for the total. */
export function billEntryLines(apAccountId: string, lines: AccountAmount[], label: string): LineInput[] {
  const total = lines.reduce((s, l) => s + l.amount, 0n);
  if (total <= 0n) throw new LedgerError("A bill needs a total above zero.");
  const out: LineInput[] = [];
  for (const l of lines) accumulate(out, l.accountId, "debit", l.amount, l.description || label);
  out.push({ accountId: apAccountId, debit: 0n, credit: total, description: label });
  return out;
}

/** Bill payment: debit payables, credit the bank or card it was paid from. */
export function billPaymentEntryLines(apAccountId: string, paymentAccountId: string, amount: bigint, label: string): LineInput[] {
  if (amount <= 0n) throw new LedgerError("A payment must be more than zero.");
  return [
    { accountId: apAccountId, debit: amount, credit: 0n, description: label },
    { accountId: paymentAccountId, debit: 0n, credit: amount, description: label },
  ];
}

/** Expense paid on the spot: debit each expense account, credit the bank, cash or card. */
export function expenseEntryLines(paymentAccountId: string, lines: AccountAmount[], label: string): LineInput[] {
  const total = lines.reduce((s, l) => s + l.amount, 0n);
  if (total <= 0n) throw new LedgerError("An expense needs a total above zero.");
  const out: LineInput[] = [];
  for (const l of lines) accumulate(out, l.accountId, "debit", l.amount, l.description || label);
  out.push({ accountId: paymentAccountId, debit: 0n, credit: total, description: label });
  return out;
}

// ---------------------------------------------------------------- applying payments

export interface OpenDoc {
  id: string;
  label: string;
  total: bigint;
  amountPaid: bigint;
}

/**
 * Check how a payment is split across open invoices or bills: every amount positive,
 * none more than what is still owed, and the split adds up to the payment.
 */
export function validateApplications(amount: bigint, apps: { docId: string; amount: bigint }[], open: Map<string, OpenDoc>) {
  if (amount <= 0n) throw new LedgerError("Enter a payment amount above zero.");
  const used = apps.filter((a) => a.amount !== 0n);
  if (used.length === 0) throw new LedgerError("Choose at least one item to apply the payment to.");
  const seen = new Set<string>();
  let sum = 0n;
  for (const a of used) {
    const doc = open.get(a.docId);
    if (!doc) throw new LedgerError("That document isn't open for this contact.");
    if (seen.has(a.docId)) throw new LedgerError(`${doc.label} is listed twice.`);
    seen.add(a.docId);
    if (a.amount < 0n) throw new LedgerError(`${doc.label}: amounts can't be negative.`);
    const due = doc.total - doc.amountPaid;
    if (a.amount > due) throw new LedgerError(`${doc.label}: only ${fmt(due)} is still owed.`);
    sum += a.amount;
  }
  if (sum !== amount) {
    throw new LedgerError(`The amounts applied (${fmt(sum)}) must add up to the payment (${fmt(amount)}).`);
  }
  return used;
}

function fmt(minor: bigint) {
  const neg = minor < 0n;
  const a = neg ? -minor : minor;
  return `${neg ? "-" : ""}${(a / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${(a % 100n).toString().padStart(2, "0")}`;
}

// ---------------------------------------------------------------- status and aging

export type DocState = "VOID" | "PAID" | "PARTIAL" | "OVERDUE" | "OPEN";

export function docState(d: { status: string; total: bigint; amountPaid: bigint; dueDate: Date }, today: Date): DocState {
  if (d.status === "VOID") return "VOID";
  if (d.amountPaid >= d.total) return "PAID";
  if (toLedgerDate(d.dueDate) < toLedgerDate(today)) return "OVERDUE";
  if (d.amountPaid > 0n) return "PARTIAL";
  return "OPEN";
}

export const AGING_BUCKETS = ["Current", "1–30 days", "31–60 days", "61–90 days", "Over 90 days"] as const;

/** Which aging column an unpaid amount falls in, by days past its due date. */
export function agingBucket(dueDate: Date, asOf: Date): number {
  const days = Math.round((toLedgerDate(asOf).getTime() - toLedgerDate(dueDate).getTime()) / 86_400_000);
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  return 4;
}
