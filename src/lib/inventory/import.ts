// Inventory from a CSV file: columns matched by heading (or chosen by hand), every row checked before
// anything is saved, then all rows go in as one transaction. The export uses the same columns, so a
// file can be edited in a spreadsheet and uploaded again with "update existing" chosen.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { parseCsv } from "../banking/parse";
import { formatAmount, parseAmount } from "../money";
import { formatQuantity, parseQuantity } from "../documents/calc";
import { CONDITIONS, conditionLabel, inventoryAccounts, receiveStockTx } from "./selling";

export interface InvField { key: string; label: string; required?: boolean; aliases: string[] }

export const INVENTORY_FIELDS: InvField[] = [
  { key: "name", label: "Name", required: true, aliases: ["name", "item", "item name", "product", "title", "product name"] },
  { key: "nicknames", label: "Nicknames", aliases: ["nicknames", "nickname", "search words", "aliases", "keywords", "tags"] },
  { key: "sku", label: "SKU", aliases: ["sku", "code", "item code", "stock code"] },
  { key: "barcode", label: "Barcode", aliases: ["barcode", "upc", "ean", "gtin", "isbn"] },
  { key: "category", label: "Category", aliases: ["category", "type", "department"] },
  { key: "brand", label: "Brand", aliases: ["brand", "make", "manufacturer"] },
  { key: "condition", label: "Condition", aliases: ["condition", "state"] },
  { key: "quantity", label: "Quantity", aliases: ["quantity", "qty", "on hand", "stock", "count", "units"] },
  { key: "cost", label: "Cost (each)", aliases: ["cost", "unit cost", "cost each", "purchase price", "paid", "buy price"] },
  { key: "retailPrice", label: "Retail price", aliases: ["retail price", "retail", "msrp", "rrp", "list price"] },
  { key: "salesPrice", label: "Sale price", aliases: ["sale price", "price", "asking price", "selling price", "sell price"] },
  { key: "minPrice", label: "Lowest price", aliases: ["lowest price", "min price", "minimum price", "floor price"] },
  { key: "location", label: "Location", aliases: ["location", "shelf", "bin", "shelf number", "storage", "place"] },
  { key: "supplierName", label: "Supplier", aliases: ["supplier", "vendor", "source", "bought from"] },
  { key: "purchaseDate", label: "Purchase date", aliases: ["purchase date", "date bought", "bought", "date acquired", "acquired"] },
  { key: "channels", label: "Listed on", aliases: ["listed on", "channels", "channel", "platforms", "listed"] },
  { key: "notes", label: "Notes", aliases: ["notes", "note", "description", "details", "comments"] },
];

const norm = (s: string) => s.trim().toLowerCase().replace(/[_*()]/g, " ").replace(/\s+/g, " ").trim();

export function guessInventoryColumns(header: string[]): Record<string, number> {
  const h = header.map(norm);
  const out: Record<string, number> = {};
  for (const f of INVENTORY_FIELDS) {
    const i = h.findIndex((x, n) => (f.aliases.includes(x) || x === norm(f.label)) && !Object.values(out).includes(n));
    if (i >= 0) out[f.key] = i;
  }
  return out;
}

/** A date cell: the date, null when empty, or undefined when it isn't a date. */
export function parseDateCell(s: string): Date | null | undefined {
  const t = s.trim();
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return valid(+m[1], +m[2], +m[3]) ?? undefined;
  m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return valid(y, +m[1], +m[2]) ?? valid(y, +m[2], +m[1]) ?? undefined; }
  return undefined;
}
function valid(y: number, mo: number, d: number) {
  const x = new Date(Date.UTC(y, mo - 1, d));
  return x.getUTCFullYear() === y && x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x : null;
}

function conditionOf(s: string): string | null | undefined {
  const t = norm(s).replace(/[-]/g, " ");
  if (!t) return null;
  if (/^(new|brand new|nwt|nib|sealed)$/.test(t)) return "NEW";
  if (/^(like new|as new|mint|open box|excellent)$/.test(t)) return "LIKE_NEW";
  if (/^(used|good|fair|pre owned|preowned|very good|acceptable)$/.test(t)) return "USED";
  if (/^(parts|for parts|broken|not working|spares)$/.test(t)) return "PARTS";
  return CONDITIONS.find((c) => norm(c.label) === t)?.value ?? undefined;
}

export interface InvRow {
  line: number;
  values: Record<string, string>;
  error?: string;
  existingId?: string;
  parsed?: {
    quantity: bigint; cost: bigint | null; retailPrice: bigint | null; salesPrice: bigint | null; minPrice: bigint | null;
    purchaseDate: Date | null; condition: string | null; channels: string[];
  };
}

export async function previewInventoryImport(companyId: string, text: string, columns?: Record<string, number>) {
  const table = parseCsv(text.replace(/^\uFEFF/, "")).filter((r) => r.some((c) => c.trim()));
  if (table.length < 2) throw new LedgerError("The file needs a header row and at least one row of data.");
  if (table.length > 5001) throw new LedgerError("Import up to 5,000 rows at a time.");
  const header = table[0];
  const map = columns ?? guessInventoryColumns(header);
  if (map.name === undefined) throw new LedgerError('Couldn\'t find a "Name" column. Choose which column holds the item name.');
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const existing = await db.item.findMany({ where: { companyId }, select: { id: true, name: true, sku: true, type: true } });
  const byName = new Map(existing.map((i) => [i.name.toLowerCase(), i]));
  const bySku = new Map(existing.filter((i) => i.sku).map((i) => [i.sku!.toLowerCase(), i]));
  const seen = new Set<string>();
  const amt = (s: string, label: string) => {
    if (!s.trim()) return null;
    const cleaned = s.replace(/[^\d.,-]/g, "");
    if (!/\d/.test(cleaned)) throw new Error(`${label} isn't a number.`);
    const v = parseAmount(cleaned, company.currency);
    if (v == null) return null;
    if (v < 0n) throw new Error(`${label} can't be negative.`);
    return v;
  };
  const rows: InvRow[] = table.slice(1).map((r, n) => {
    const values: Record<string, string> = {};
    for (const f of INVENTORY_FIELDS) values[f.key] = map[f.key] !== undefined ? (r[map[f.key]] ?? "").trim() : "";
    const row: InvRow = { line: n + 2, values };
    const name = values.name;
    try {
      if (!name) throw new Error("No name.");
      if (name.length > 100) throw new Error("Name is longer than 100 characters.");
      const key = (values.sku || name).toLowerCase();
      if (seen.has(key)) throw new Error(values.sku ? "Same SKU as an earlier row." : "Same name as an earlier row.");
      seen.add(key);
      const match = (values.sku && bySku.get(values.sku.toLowerCase())) || byName.get(name.toLowerCase());
      if (match) {
        if (match.type !== "INVENTORY") throw new Error(`"${match.name}" is a service or non-stock product, so it can't be updated as inventory.`);
        row.existingId = match.id;
      }
      let quantity = 1000n;
      if (values.quantity) {
        const q = parseQuantity(values.quantity.replace(/,/g, ""));
        if (q == null || q < 0n) throw new Error("Quantity isn't a number.");
        quantity = q;
      }
      let cost: bigint | null, retailPrice: bigint | null, salesPrice: bigint | null, minPrice: bigint | null;
      try { cost = amt(values.cost, "Cost"); } catch (e) { throw new Error((e as Error).message.includes("negative") ? (e as Error).message : "Cost isn't a number."); }
      try { retailPrice = amt(values.retailPrice, "Retail price"); } catch (e) { throw new Error((e as Error).message.includes("negative") ? (e as Error).message : "Retail price isn't a number."); }
      try { salesPrice = amt(values.salesPrice, "Sale price"); } catch (e) { throw new Error((e as Error).message.includes("negative") ? (e as Error).message : "Sale price isn't a number."); }
      try { minPrice = amt(values.minPrice, "Lowest price"); } catch (e) { throw new Error((e as Error).message.includes("negative") ? (e as Error).message : "Lowest price isn't a number."); }
      const condition = conditionOf(values.condition);
      if (condition === undefined) throw new Error(`Condition "${values.condition}" isn't one of New, Like new, Used or For parts.`);
      const purchaseDate = parseDateCell(values.purchaseDate);
      if (purchaseDate === undefined) throw new Error("Purchase date should look like 2026-03-31.");
      const channels = values.channels.split(/[;,|]/).map((c) => c.trim()).filter(Boolean);
      if (channels.some((c) => c.length > 40)) throw new Error("A channel name is longer than 40 characters.");
      row.parsed = { quantity, cost, retailPrice, salesPrice, minPrice, purchaseDate, condition, channels };
    } catch (e) {
      row.error = (e as Error).message;
    }
    return row;
  });
  return { header, columns: map, rows };
}

export interface InventoryImportOptions {
  /** "skip" leaves items that already exist alone; "update" overwrites their details (not their stock). */
  existing: "skip" | "update";
  /** "opening" for stock already owned, or the bank, cash or credit card account it was paid from. */
  source: "opening" | string;
  /** Add channels named in the file that don't exist yet. */
  createChannels: boolean;
}

export async function runInventoryImport(companyId: string, actor: Actor, text: string, columns: Record<string, number> | undefined, opts: InventoryImportOptions) {
  const { rows } = await previewInventoryImport(companyId, text, columns);
  const good = rows.filter((r) => !r.error && (!r.existingId || opts.existing === "update"));
  if (good.length === 0) throw new LedgerError("There's nothing to import: every row already exists or has a problem.");
  const today = new Date();
  return db.$transaction(async (tx) => {
    const acc = await inventoryAccounts(tx, companyId);
    const channels = new Map((await tx.salesChannel.findMany({ where: { companyId } })).map((c) => [c.name.toLowerCase(), c.id]));
    const wanted = [...new Set(good.flatMap((r) => r.parsed!.channels))];
    const unknown = wanted.filter((c) => !channels.has(c.toLowerCase()));
    if (unknown.length && !opts.createChannels) throw new LedgerError(`These channels don't exist yet: ${unknown.join(", ")}. Add them in Sales channels, or tick "Add channels named in the file".`);
    let pos = channels.size;
    for (const name of unknown) {
      if (channels.has(name.toLowerCase())) continue;
      const c = await tx.salesChannel.create({ data: { companyId, name, position: pos++ } });
      channels.set(name.toLowerCase(), c.id);
    }
    let created = 0, updated = 0;
    for (const r of good) {
      const p = r.parsed!, v = r.values;
      const details = {
        name: v.name, nicknames: v.nicknames || null, sku: v.sku || null, barcode: v.barcode || null, category: v.category || null,
        brand: v.brand || null, condition: p.condition, retailPrice: p.retailPrice, salesPrice: p.salesPrice, minPrice: p.minPrice,
        purchaseCost: p.cost, location: v.location || null, supplierName: v.supplierName || null,
        purchaseDate: p.purchaseDate, notes: v.notes || null,
      };
      let itemId: string;
      if (r.existingId) {
        // Only overwrite what the file actually has, so a partial file doesn't blank out details.
        const data = Object.fromEntries(Object.entries(details).filter(([, val]) => val != null));
        await tx.item.update({ where: { id: r.existingId }, data });
        itemId = r.existingId; updated++;
      } else {
        const item = await tx.item.create({ data: { ...details, companyId, type: "INVENTORY", incomeAccountId: acc.income.id, expenseAccountId: acc.cogs.id, assetAccountId: acc.asset.id } });
        if (p.quantity > 0n) await receiveStockTx(tx, companyId, actor, item, { quantity: p.quantity, unitCost: p.cost ?? 0n, source: opts.source, date: p.purchaseDate ?? today });
        itemId = item.id; created++;
      }
      if (p.channels.length) {
        await tx.itemListing.createMany({ data: p.channels.map((c) => ({ itemId, channelId: channels.get(c.toLowerCase())! })), skipDuplicates: true });
      }
    }
    await audit(tx, companyId, actor, {
      action: "import.inventory", entityType: "Import", entityId: companyId,
      summary: `Imported inventory from a CSV file: ${created} added, ${updated} updated${unknown.length ? `, new channels ${unknown.join(", ")}` : ""}`,
      after: { created, updated, skipped: rows.length - good.length },
    });
    return { created, updated, skipped: rows.length - good.length, newChannels: unknown };
  }, { timeout: 120_000 });
}

const cell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** The inventory as CSV, in the same columns the import reads. */
export async function exportInventoryCsv(companyId: string, includeArchived = false) {
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const items = await db.item.findMany({
    where: { companyId, type: "INVENTORY", ...(includeArchived ? {} : { isActive: true }) },
    include: { listings: { include: { channel: { select: { name: true } } } } }, orderBy: { name: "asc" },
  });
  const m = (x: bigint | null) => (x == null ? "" : formatAmount(x, company.currency));
  const avg = (i: (typeof items)[number]) => (i.qtyOnHand > 0n ? (i.stockValue * 1000n) / i.qtyOnHand : i.purchaseCost);
  const lines = [INVENTORY_FIELDS.map((f) => f.label).join(",")];
  for (const i of items) {
    const row: Record<string, string> = {
      name: i.name, nicknames: i.nicknames ?? "", sku: i.sku ?? "", barcode: i.barcode ?? "", category: i.category ?? "", brand: i.brand ?? "",
      condition: conditionLabel(i.condition), quantity: formatQuantity(i.qtyOnHand), cost: m(avg(i)), retailPrice: m(i.retailPrice),
      salesPrice: m(i.salesPrice), minPrice: m(i.minPrice), location: i.location ?? "", supplierName: i.supplierName ?? "",
      purchaseDate: i.purchaseDate ? toLedgerDate(i.purchaseDate).toISOString().slice(0, 10) : "",
      channels: i.listings.map((l) => l.channel.name).join("; "), notes: i.notes ?? "",
    };
    lines.push(INVENTORY_FIELDS.map((f) => cell(row[f.key])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

/** A small example file for the import page. */
export const EXAMPLE_CSV = [
  INVENTORY_FIELDS.map((f) => f.label).join(","),
  'Nike Air Max 90 Red,"red nike 10, am90",NK-AM90-10,,Shoes,Nike,Used,1,25.00,130.00,75.00,60.00,Garage – Shelf B3,Thrift store,2026-11-02,eBay; Facebook,Size 10 men',
  'PS5 Slim Console,"ps5 slim, playstation",SONY-PS5S,711719577416,Electronics,Sony,Like new,2,310.00,449.99,399.00,360.00,Office – Bin 4,Wholesale,2026-12-01,Amazon,',
].join("\r\n") + "\r\n";

// ---------------------------------------------------------------- sold list

export interface SoldFilter { channel?: string; from?: string; to?: string; below?: string; q?: string; undone?: string }

/** Channel sales for the Sold tab and its CSV, newest first. */
export async function soldList(companyId: string, f: SoldFilter, take = 1000) {
  const from = f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from) ? new Date(`${f.from}T00:00:00Z`) : undefined;
  const to = f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to) ? new Date(`${f.to}T23:59:59.999Z`) : undefined;
  const q = f.q?.trim();
  const rows = await db.channelSale.findMany({
    where: {
      companyId, ...(f.undone ? {} : { status: "POSTED" }), ...(f.channel ? { channelId: f.channel } : {}),
      ...(from || to ? { soldAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(q ? { OR: [{ item: { name: { contains: q, mode: "insensitive" } } }, { buyer: { contains: q, mode: "insensitive" } }, { orderNumber: { contains: q, mode: "insensitive" } }, { item: { sku: { contains: q, mode: "insensitive" } } }] } : {}),
    },
    include: { item: { select: { id: true, name: true, sku: true, category: true, minPrice: true } }, channel: { select: { name: true, color: true } } },
    orderBy: { soldAt: "desc" }, take,
  });
  // "Below lowest price" compares the price per unit with the item's lowest price.
  return f.below ? rows.filter((r) => r.item.minPrice != null && (r.price * 1000n) / r.quantity < r.item.minPrice) : rows;
}

export async function soldCsv(companyId: string, f: SoldFilter) {
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const rows = await soldList(companyId, f, 20000);
  const m = (x: bigint) => formatAmount(x, company.currency);
  const lines = ["Sold at,Item,SKU,Category,Channel,Quantity,Sold for,Shipping charged,Fees,Shipping paid,Cost,Profit,Buyer,Order number,Note,Status"];
  for (const r of rows) {
    const profit = r.price + r.shippingCharged - r.fees - r.shippingCost - r.cost;
    lines.push([
      r.soldAt.toISOString().slice(0, 16).replace("T", " "), r.item.name, r.item.sku ?? "", r.item.category ?? "", r.channel.name, formatQuantity(r.quantity),
      m(r.price), m(r.shippingCharged), m(r.fees), m(r.shippingCost), m(r.cost), m(profit), r.buyer ?? "", r.orderNumber ?? "", r.note ?? "", r.status === "VOID" ? "Undone" : "Sold",
    ].map(cell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
