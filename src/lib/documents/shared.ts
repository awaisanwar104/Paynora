// Helpers shared by every document service: accounts, currencies, stock and line pricing.
import type { Account, Item } from "@prisma/client";
import type { Tx } from "../db";
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";
import { formatAmount } from "../money";
import { FX_SCALE, toHome } from "../fx";
import { costOut } from "../inventory/calc";
import { lineAmount, taxAmount } from "./calc";

export const DEPOSIT_DETAIL_TYPES = ["Bank", "Cash"];
export const PAYMENT_DETAIL_TYPES = ["Bank", "Cash", "Credit card"];

// ---------------------------------------------------------------- accounts

export async function systemAccount(tx: Tx, companyId: string, detailType: string): Promise<Account> {
  const a = await tx.account.findFirst({ where: { companyId, detailType, isSystem: true } });
  if (!a) throw new LedgerError(`This company has no ${detailType.toLowerCase()} account.`);
  return a;
}

export async function activeAccount(tx: Tx, companyId: string, id: string, what: string): Promise<Account> {
  const a = await tx.account.findFirst({ where: { id, companyId } });
  if (!a) throw new LedgerError(`Choose ${what}.`);
  if (!a.isActive) throw new LedgerError(`${a.name} is inactive.`);
  return a;
}

/** Accounts that money can be spent on: expenses, and assets bought (but not receivables or bank). */
export function assertSpendAccount(a: Account) {
  const ok = a.type === "EXPENSE" || (a.type === "ASSET" && !["Accounts receivable", ...DEPOSIT_DETAIL_TYPES].includes(a.detailType));
  if (!ok) throw new LedgerError(`${a.name} can't be used as an expense category.`);
}

/** Find an account by detail type, or create it with the given code and name. */
export async function ensureAccount(
  tx: Tx, companyId: string,
  spec: { detailType: string; type: Account["type"]; code: string; name: string },
): Promise<Account> {
  const found = await tx.account.findFirst({ where: { companyId, detailType: spec.detailType, isActive: true }, orderBy: { code: "asc" } });
  if (found) return found;
  let code = spec.code;
  for (let i = 0; await tx.account.findUnique({ where: { companyId_code: { companyId, code } } }); i++) code = String(Number(spec.code) + i + 1);
  return tx.account.create({ data: { companyId, code, name: spec.name, type: spec.type, detailType: spec.detailType } });
}

export const fxAccount = (tx: Tx, companyId: string) =>
  ensureAccount(tx, companyId, { detailType: "Exchange gain or loss", type: "EXPENSE", code: "7900", name: "Exchange gain or loss" });

export function money(minor: bigint, currency: string) {
  return formatAmount(minor, currency, { symbol: true });
}

export async function homeCurrency(tx: Tx, companyId: string) {
  return (await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { currency: true } })).currency;
}

// ---------------------------------------------------------------- currencies

/**
 * The rate to use for a document: the one typed on the form, else the latest saved rate on or
 * before the document date. The company's own currency is always 1.
 */
export async function rateFor(tx: Tx, companyId: string, home: string, currency: string, date: Date, given?: bigint | null): Promise<bigint> {
  if (currency === home) return FX_SCALE;
  if (given != null) {
    if (given <= 0n) throw new LedgerError("The exchange rate must be above zero.");
    return given;
  }
  const r = await tx.exchangeRate.findFirst({
    where: { companyId, currency, date: { lte: toLedgerDate(date) } },
    orderBy: { date: "desc" },
  });
  if (!r) throw new LedgerError(`There's no ${currency} exchange rate on or before this date. Add one in Settings → Currencies, or type the rate on the form.`);
  return r.rate;
}

// ---------------------------------------------------------------- tracking and projects

/** A project to tag a document with: must exist, be active and (for a customer document) belong to that customer. */
export async function projectFor(tx: Tx, companyId: string, projectId: string | null | undefined, customerId?: string) {
  if (!projectId) return null;
  const p = await tx.project.findFirst({ where: { id: projectId, companyId } });
  if (!p) throw new LedgerError("That project doesn't exist.");
  if (p.status !== "ACTIVE") throw new LedgerError(`${p.name} is completed. Reopen it to add to it.`);
  if (customerId && p.customerId && p.customerId !== customerId) throw new LedgerError(`${p.name} is for a different customer.`);
  return p;
}

// ---------------------------------------------------------------- stock

/** Lock an item's stock row for the rest of the transaction and read it. */
async function lockStock(tx: Tx, itemId: string) {
  const rows = await tx.$queryRaw<{ qtyOnHand: bigint; stockValue: bigint }[]>`
    SELECT "qtyOnHand", "stockValue" FROM "Item" WHERE id = ${itemId} FOR UPDATE`;
  if (rows.length !== 1) throw new LedgerError("That product doesn't exist.");
  return rows[0];
}

/** Take stock out at average cost; returns the cost taken. */
export async function stockOut(tx: Tx, item: Pick<Item, "id" | "name">, qty: bigint): Promise<bigint> {
  const s = await lockStock(tx, item.id);
  const cost = costOut(s, qty, item.name);
  await tx.item.update({ where: { id: item.id }, data: { qtyOnHand: s.qtyOnHand - qty, stockValue: s.stockValue - cost } });
  return cost;
}

/** Put stock in at a known value (a purchase, a return, or undoing a sale). */
export async function stockIn(tx: Tx, itemId: string, qty: bigint, value: bigint) {
  await lockStock(tx, itemId);
  await tx.item.update({ where: { id: itemId }, data: { qtyOnHand: { increment: qty }, stockValue: { increment: value } } });
}

/** Undo a purchase: take back exactly what it added. Refused if that stock has since been sold. */
export async function stockUndoIn(tx: Tx, item: Pick<Item, "id" | "name">, qty: bigint, value: bigint) {
  const s = await lockStock(tx, item.id);
  if (s.qtyOnHand < qty) throw new LedgerError(`Some of the ${item.name} from this document has been sold. Record a stock adjustment instead.`);
  if (s.stockValue < value) throw new LedgerError(`The stock value of ${item.name} has changed too much since. Record a stock adjustment instead.`);
  await tx.item.update({ where: { id: item.id }, data: { qtyOnHand: s.qtyOnHand - qty, stockValue: s.stockValue - value } });
}

/** Ledger lines for cost of goods sold: debit the item's cost account, credit its inventory account. */
export function cogsLines(moves: { item: Pick<Item, "expenseAccountId" | "assetAccountId" | "name">; cost: bigint }[], label: string, reverse = false): LineInput[] {
  const out: LineInput[] = [];
  for (const m of moves) {
    if (m.cost === 0n) continue;
    const dr = reverse ? m.item.assetAccountId : m.item.expenseAccountId;
    const cr = reverse ? m.item.expenseAccountId : m.item.assetAccountId;
    if (!dr || !cr) throw new LedgerError(`${m.item.name} needs an inventory account and a cost of goods sold account.`);
    out.push({ accountId: dr, debit: m.cost, credit: 0n, description: `Cost of ${m.item.name} · ${label}` });
    out.push({ accountId: cr, debit: 0n, credit: m.cost, description: `Cost of ${m.item.name} · ${label}` });
  }
  return out;
}

// ---------------------------------------------------------------- sales lines

export interface SalesLineInput {
  itemId?: string | null;
  description: string;
  quantity: bigint; // thousandths
  unitPrice: bigint;
  accountId?: string | null; // defaults to the item's income account
  taxRateId?: string | null;
}

export interface PricedSalesLine {
  item: Item | null;
  itemId: string | null;
  description: string;
  quantity: bigint;
  unitPrice: bigint;
  accountId: string;
  taxRateId: string | null;
  amount: bigint;
  taxAmount: bigint;
  taxAccountId: string | null;
  position: number;
}

/** Check and price the lines of an invoice, sales receipt, credit note or estimate (in the document's currency). */
export async function priceSalesLines(tx: Tx, companyId: string, lines: SalesLineInput[], what: string): Promise<PricedSalesLine[]> {
  if (lines.length === 0) throw new LedgerError(`Add at least one line to the ${what}.`);
  const out: PricedSalesLine[] = [];
  for (const [i, l] of lines.entries()) {
    const n = i + 1;
    const item = l.itemId ? await tx.item.findFirst({ where: { id: l.itemId, companyId } }) : null;
    if (l.itemId && !item) throw new LedgerError(`Line ${n}: that product or service doesn't exist.`);
    const accountId = l.accountId || item?.incomeAccountId;
    if (!accountId) throw new LedgerError(`Line ${n}: choose a product or service, or an income account.`);
    const account = await activeAccount(tx, companyId, accountId, `an income account on line ${n}`);
    if (account.type !== "INCOME") throw new LedgerError(`Line ${n}: ${account.name} isn't an income account.`);
    const description = (l.description || item?.name || "").trim();
    if (!description) throw new LedgerError(`Line ${n}: add a description.`);
    if (item?.type === "INVENTORY" && l.quantity <= 0n) throw new LedgerError(`Line ${n}: enter a quantity for ${item.name}.`);
    const amount = lineAmount(l.quantity, l.unitPrice);
    let tax = 0n;
    let taxAccountId: string | null = null;
    if (l.taxRateId) {
      const rate = await tx.taxRate.findFirst({ where: { id: l.taxRateId, companyId } });
      if (!rate || !rate.isActive) throw new LedgerError(`Line ${n}: choose an active tax rate.`);
      tax = taxAmount(amount, rate.rateBps);
      taxAccountId = rate.accountId;
    }
    out.push({
      item, itemId: item?.id ?? null, description, quantity: l.quantity, unitPrice: l.unitPrice,
      accountId, taxRateId: l.taxRateId || null, amount, taxAmount: tax, taxAccountId, position: i,
    });
  }
  return out;
}

/** The same lines with amounts converted to the company's currency, for posting. */
export function homeLines(lines: PricedSalesLine[], rate: bigint, currency: string, home: string) {
  return lines.map((l) => ({
    accountId: l.accountId,
    amount: toHome(l.amount, rate, currency, home),
    taxAccountId: l.taxAccountId,
    taxAmount: toHome(l.taxAmount, rate, currency, home),
  }));
}
