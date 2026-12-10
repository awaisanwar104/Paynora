// Importing customers, vendors and products from a CSV file (exported from a spreadsheet or another
// accounting product). Columns are matched by their headings; each row is checked before anything
// is saved, and the whole file goes in as one transaction.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { LedgerError } from "../ledger/validate";
import { parseCsv } from "../banking/parse";
import { parseAmount } from "../money";

export type ListKind = "customers" | "vendors" | "products";

export interface FieldSpec { key: string; label: string; required?: boolean; aliases: string[] }

export const FIELDS: Record<ListKind, FieldSpec[]> = {
  customers: [
    { key: "displayName", label: "Name", required: true, aliases: ["name", "display name", "customer", "customer name", "full name"] },
    { key: "companyName", label: "Company", aliases: ["company", "company name", "business"] },
    { key: "email", label: "Email", aliases: ["email", "e-mail", "email address"] },
    { key: "phone", label: "Phone", aliases: ["phone", "telephone", "mobile", "phone number"] },
    { key: "address", label: "Address", aliases: ["address", "billing address", "street"] },
    { key: "terms", label: "Terms (days)", aliases: ["terms", "payment terms", "net days"] },
    { key: "currency", label: "Currency", aliases: ["currency", "currency code"] },
    { key: "notes", label: "Notes", aliases: ["notes", "note", "memo"] },
  ],
  vendors: [
    { key: "displayName", label: "Name", required: true, aliases: ["name", "display name", "vendor", "vendor name", "supplier", "payee"] },
    { key: "companyName", label: "Company", aliases: ["company", "company name", "business"] },
    { key: "email", label: "Email", aliases: ["email", "e-mail", "email address"] },
    { key: "phone", label: "Phone", aliases: ["phone", "telephone", "mobile", "phone number"] },
    { key: "address", label: "Address", aliases: ["address", "street"] },
    { key: "terms", label: "Terms (days)", aliases: ["terms", "payment terms", "net days"] },
    { key: "currency", label: "Currency", aliases: ["currency", "currency code"] },
    { key: "notes", label: "Notes", aliases: ["notes", "note", "memo"] },
  ],
  products: [
    { key: "name", label: "Name", required: true, aliases: ["name", "product", "product/service", "item", "item name", "service"] },
    { key: "sku", label: "SKU", aliases: ["sku", "code", "item code"] },
    { key: "type", label: "Type", aliases: ["type", "item type"] },
    { key: "description", label: "Description", aliases: ["description", "sales description"] },
    { key: "salesPrice", label: "Price", aliases: ["price", "sales price", "rate", "unit price", "sales price/rate"] },
    { key: "purchaseCost", label: "Cost", aliases: ["cost", "purchase cost", "unit cost"] },
    { key: "taxable", label: "Taxable", aliases: ["taxable", "tax"] },
  ],
};

const norm = (s: string) => s.trim().toLowerCase().replace(/[_*]/g, " ").replace(/\s+/g, " ");

/** Column index for each field, matched from the header row. */
export function guessColumns(kind: ListKind, header: string[]): Record<string, number> {
  const h = header.map(norm);
  const out: Record<string, number> = {};
  for (const f of FIELDS[kind]) {
    const i = h.findIndex((x) => f.aliases.includes(x) || x === norm(f.label));
    if (i >= 0 && !Object.values(out).includes(i)) out[f.key] = i;
  }
  return out;
}

export interface ImportRow { line: number; values: Record<string, string>; error?: string; duplicate?: boolean }

const truthy = (s: string) => /^(y|yes|true|1|taxable)$/i.test(s.trim());

/** Read the file and check every row. Nothing is saved. */
export async function previewImport(companyId: string, kind: ListKind, text: string, columns?: Record<string, number>) {
  const table = parseCsv(text.replace(/^﻿/, "")).filter((r) => r.some((c) => c.trim()));
  if (table.length < 2) throw new LedgerError("The file needs a header row and at least one row of data.");
  if (table.length > 2001) throw new LedgerError("Import up to 2,000 rows at a time.");
  const header = table[0];
  const map = columns ?? guessColumns(kind, header);
  const req = FIELDS[kind].find((f) => f.required)!;
  if (map[req.key] === undefined) throw new LedgerError(`Couldn't find a "${req.label}" column. Choose which column holds it.`);
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const existing = new Set((kind === "customers"
    ? await db.customer.findMany({ where: { companyId }, select: { displayName: true } }).then((r) => r.map((x) => x.displayName))
    : kind === "vendors"
      ? await db.vendor.findMany({ where: { companyId }, select: { displayName: true } }).then((r) => r.map((x) => x.displayName))
      : await db.item.findMany({ where: { companyId }, select: { name: true } }).then((r) => r.map((x) => x.name))).map((n) => n.toLowerCase()));
  const seen = new Set<string>();
  const rows: ImportRow[] = table.slice(1).map((r, i) => {
    const values: Record<string, string> = {};
    for (const f of FIELDS[kind]) values[f.key] = map[f.key] !== undefined ? (r[map[f.key]] ?? "").trim() : "";
    const row: ImportRow = { line: i + 2, values };
    const name = values[req.key];
    if (!name) row.error = `No ${req.label.toLowerCase()}.`;
    else if (name.length > 100) row.error = "Name is longer than 100 characters.";
    else if (existing.has(name.toLowerCase())) row.duplicate = true;
    else if (seen.has(name.toLowerCase())) row.error = "Same name as an earlier row.";
    seen.add(name.toLowerCase());
    if (!row.error && values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) row.error = "Email doesn't look right.";
    if (!row.error && values.terms && !/^(net\s*)?\d{1,3}$/i.test(values.terms)) row.error = "Terms should be a number of days.";
    if (!row.error && values.currency && !/^[A-Za-z]{3}$/.test(values.currency)) row.error = "Currency should be a 3-letter code like EUR.";
    if (!row.error && kind === "products") {
      for (const k of ["salesPrice", "purchaseCost"]) {
        try { if ((parseAmount(values[k].replace(/[^\d.,-]/g, ""), company.currency) ?? 0n) < 0n) row.error = "Prices can't be negative."; }
        catch { row.error = `${k === "salesPrice" ? "Price" : "Cost"} isn't a number.`; }
      }
    }
    return row;
  });
  return { header, columns: map, rows };
}

/**
 * Save the rows that checked out. Names that already exist are skipped (never overwritten).
 * Products come in as services, or as non-stock products when their type says so; stock-tracked
 * products need accounts and opening stock, so set those up by hand.
 */
export async function runImport(companyId: string, actor: Actor, kind: ListKind, text: string, columns?: Record<string, number>, incomeAccountId?: string | null) {
  const { rows } = await previewImport(companyId, kind, text, columns);
  const good = rows.filter((r) => !r.error && !r.duplicate);
  if (good.length === 0) throw new LedgerError("There's nothing new to import: every row is a duplicate or has a problem.");
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  return db.$transaction(async (tx) => {
    const terms = (s: string) => (s ? Number(s.replace(/\D/g, "")) : null);
    const cur = (s: string) => (s && s.toUpperCase() !== company.currency ? s.toUpperCase() : null);
    if (kind === "customers") {
      await tx.customer.createMany({ data: good.map((r) => ({ companyId, displayName: r.values.displayName, companyName: r.values.companyName || null, email: r.values.email || null, phone: r.values.phone || null, billingAddress: r.values.address || null, terms: terms(r.values.terms), currency: cur(r.values.currency), notes: r.values.notes || null })) });
    } else if (kind === "vendors") {
      await tx.vendor.createMany({ data: good.map((r) => ({ companyId, displayName: r.values.displayName, companyName: r.values.companyName || null, email: r.values.email || null, phone: r.values.phone || null, address: r.values.address || null, terms: terms(r.values.terms), currency: cur(r.values.currency), notes: r.values.notes || null })) });
    } else {
      const income = incomeAccountId
        ? await tx.account.findFirst({ where: { id: incomeAccountId, companyId, type: "INCOME", isActive: true } })
        : await tx.account.findFirst({ where: { companyId, type: "INCOME", isActive: true }, orderBy: { code: "asc" } });
      if (!income) throw new LedgerError("Choose an income account for the products.");
      const amt = (s: string) => (s ? parseAmount(s.replace(/[^\d.,-]/g, ""), company.currency) : null);
      await tx.item.createMany({ data: good.map((r) => ({
        companyId, name: r.values.name, sku: r.values.sku || null, description: r.values.description || null,
        type: /non|product|good/i.test(r.values.type) ? "NON_INVENTORY" as const : "SERVICE" as const,
        salesPrice: amt(r.values.salesPrice), purchaseCost: amt(r.values.purchaseCost), incomeAccountId: income.id,
        taxable: r.values.taxable ? truthy(r.values.taxable) : true,
      })) });
    }
    await audit(tx, companyId, actor, { action: `import.${kind}`, entityType: "Import", entityId: companyId, summary: `Imported ${good.length} ${kind} from a CSV file`, after: { count: good.length, skipped: rows.length - good.length } });
    return { imported: good.length, skipped: rows.length - good.length };
  });
}
