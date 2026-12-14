// Data for document forms, and parsing of what those forms send back.
import { z } from "zod";
import { db } from "../db";
import { formatAmount } from "../money";
import { formatQuantity } from "./calc";
import { latestRates } from "../currencies/service";
import { parseFxRate } from "../fx";
import { LedgerError } from "../ledger/validate";
import { DEPOSIT_DETAIL_TYPES, PAYMENT_DETAIL_TYPES } from "./shared";
import type { SalesLineInput } from "./shared";
import { amountOf, quantityOf } from "./forms";
import { moneyAccounts, spendAccounts } from "./queries";

const label = (a: { code: string; name: string }) => `${a.code} ${a.name}`;

export async function tagOptions(companyId: string) {
  const [classes, locations] = await Promise.all([
    db.trackingClass.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" } }),
    db.location.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" } }),
  ]);
  return { classes: classes.map((c) => ({ id: c.id, label: c.name })), locations: locations.map((c) => ({ id: c.id, label: c.name })) };
}

/** Everything the sales document form needs. */
export async function salesFormData(company: { id: string; currency: string }) {
  const companyId = company.id;
  const [customers, items, rates, income, deposits, tags, savedRates] = await Promise.all([
    db.customer.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true, terms: true, currency: true }, orderBy: { displayName: "asc" } }),
    db.item.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" } }),
    db.taxRate.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true, rateBps: true }, orderBy: { name: "asc" } }),
    db.account.findMany({ where: { companyId, isActive: true, type: "INCOME" }, orderBy: { code: "asc" } }),
    moneyAccounts(companyId, DEPOSIT_DETAIL_TYPES),
    tagOptions(companyId),
    latestRates(companyId),
  ]);
  return {
    customers,
    items: items.map((i) => ({
      id: i.id, name: i.name, description: i.description, taxable: i.taxable,
      price: i.salesPrice != null ? formatAmount(i.salesPrice, company.currency) : "",
      stock: i.type === "INVENTORY" ? formatQuantity(i.qtyOnHand) : undefined,
    })),
    rates, income: income.map((a) => ({ id: a.id, label: label(a) })), depositAccounts: deposits,
    ...tags, savedRates, home: company.currency,
  };
}

/** Everything the bill, expense, purchase order and vendor credit form needs. */
export async function spendFormData(company: { id: string; currency: string }) {
  const companyId = company.id;
  const [vendors, categories, items, payAccounts, tags, savedRates] = await Promise.all([
    db.vendor.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true, terms: true, currency: true }, orderBy: { displayName: "asc" } }),
    spendAccounts(companyId),
    db.item.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" } }),
    moneyAccounts(companyId, PAYMENT_DETAIL_TYPES),
    tagOptions(companyId),
    latestRates(companyId),
  ]);
  return {
    vendors,
    categories,
    items: items.map((i) => ({ id: i.id, label: i.name, stock: i.type === "INVENTORY", cost: i.purchaseCost != null ? formatAmount(i.purchaseCost, company.currency) : "" })),
    payAccounts,
    ...tags, savedRates, home: company.currency,
  };
}

// ---------------------------------------------------------------- parsing

export const salesLineSchema = z.object({
  itemId: z.string().default(""), description: z.string().max(500).default(""), quantity: z.string().default(""), unitPrice: z.string().default(""), taxRateId: z.string().default(""),
});

export const salesPayloadSchema = z.object({
  customerId: z.string().default(""), date: z.string().default(""), dueDate: z.string().default(""), expiryDate: z.string().default(""),
  memo: z.string().max(1000).default(""), projectId: z.string().default(""), classId: z.string().default(""), locationId: z.string().default(""),
  fxRate: z.string().default(""), depositAccountId: z.string().default(""), method: z.string().max(40).default(""), reference: z.string().max(60).default(""),
  name: z.string().max(100).default(""), every: z.string().default("1"), unit: z.string().default("MONTH"), endDate: z.string().default(""), remaining: z.string().default(""),
  lines: z.array(salesLineSchema).max(200),
});
export type SalesPayload = z.infer<typeof salesPayloadSchema>;

export function salesLines(lines: SalesPayload["lines"], currency: string): SalesLineInput[] {
  return lines
    .filter((l) => l.itemId || l.description.trim() || l.unitPrice.trim())
    .map((l, i) => ({
      itemId: l.itemId && !l.itemId.startsWith("acct:") ? l.itemId : null,
      accountId: l.itemId.startsWith("acct:") ? l.itemId.slice(5) : null,
      description: l.description,
      quantity: quantityOf(l.quantity, `Line ${i + 1}`),
      unitPrice: amountOf(l.unitPrice, currency, `Line ${i + 1}`),
      taxRateId: l.taxRateId || null,
    }));
}

export const fxOf = (s: string) => (s.trim() ? parseFxRate(s) : null);

/** The currency a customer's or vendor's documents are in. */
export async function contactCurrency(kind: "customer" | "vendor", companyId: string, id: string, home: string) {
  if (!id) return home;
  const c = kind === "customer"
    ? await db.customer.findFirst({ where: { id, companyId }, select: { currency: true } })
    : await db.vendor.findFirst({ where: { id, companyId }, select: { currency: true } });
  if (!c) throw new LedgerError(`That ${kind} doesn't exist.`);
  return c.currency ?? home;
}

export const spendLineSchema = z.object({
  target: z.string().default(""), description: z.string().max(300).default(""), quantity: z.string().default(""), amount: z.string().default(""), unitCost: z.string().default(""),
});

export const spendPayloadSchema = z.object({
  partyId: z.string().default(""), date: z.string().default(""), dueDate: z.string().default(""), accountId: z.string().default(""),
  reference: z.string().max(60).default(""), memo: z.string().max(1000).default(""), projectId: z.string().default(""),
  classId: z.string().default(""), locationId: z.string().default(""), fxRate: z.string().default(""), shipTo: z.string().max(500).default(""),
  name: z.string().max(100).default(""), every: z.string().default("1"), unit: z.string().default("MONTH"), endDate: z.string().default(""), remaining: z.string().default(""),
  lines: z.array(spendLineSchema).max(200),
});
export type SpendPayload = z.infer<typeof spendPayloadSchema>;

/** Spend lines: a target is "acct:<id>" for a category or "item:<id>" for a product bought. */
export function spendLines(lines: SpendPayload["lines"], currency: string) {
  return lines
    .filter((l) => l.target || l.amount.trim() || l.description.trim())
    .map((l, i) => {
      const isItem = l.target.startsWith("item:");
      return {
        accountId: isItem ? "" : l.target.replace(/^acct:/, ""),
        itemId: isItem ? l.target.slice(5) : null,
        quantity: isItem && l.quantity.trim() ? quantityOf(l.quantity, `Line ${i + 1}`) : null,
        amount: amountOf(l.amount, currency, `Line ${i + 1}`),
        description: l.description,
      };
    });
}
