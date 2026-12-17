// Selling from inventory (Part 7): the company's own sales channels (eBay, Facebook, a shop counter…),
// seller details on products, listings, "Mark as sold" with fees and shipping, undo, archive, delete
// and write-off. Every sale posts one balanced journal entry; stock moves at average cost.
import type { Account, Item, Prisma } from "@prisma/client";
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { formatQuantity } from "../documents/calc";
import { DEPOSIT_DETAIL_TYPES, PAYMENT_DETAIL_TYPES, activeAccount, cogsLines, ensureAccount, money, stockIn, stockOut } from "../documents/shared";
import type { LineInput } from "../ledger/validate";

type Tx = Prisma.TransactionClient;
const ONE = 1000n; // quantities are thousandths

// ---------------------------------------------------------------- pure helpers

/** Fee for a sale: a percentage (in basis points) of the price plus a fixed amount, rounded half up. */
export function channelFee(ch: { feeBasisPoints: number; feeFixed: bigint }, price: bigint): bigint {
  if (price <= 0n) return 0n;
  return (price * BigInt(ch.feeBasisPoints) + 5000n) / 10000n + ch.feeFixed;
}

/** Total for a sale: price each × quantity (thousandths), rounded half up to the smallest unit. */
export function saleTotal(unitPrice: bigint, quantity: bigint): bigint {
  if (unitPrice < 0n || quantity <= 0n) return 0n;
  return (unitPrice * quantity + ONE / 2n) / ONE;
}

/** "13.25" → 1325 basis points. */
export function parsePercent(s: string): number {
  const t = s.trim().replace(/%$/, "");
  if (!t) return 0;
  if (!/^\d{1,2}(\.\d{1,2})?$|^100(\.0{1,2})?$/.test(t)) throw new LedgerError("Enter the fee as a percentage between 0 and 100, like 13.25.");
  const [a, b = ""] = t.split(".");
  return Number(a) * 100 + Number((b + "00").slice(0, 2));
}

export const formatPercent = (bp: number) => `${Math.floor(bp / 100)}${bp % 100 ? "." + String(bp % 100).padStart(2, "0").replace(/0$/, "") : ""}%`;

export interface SaleMoney { price: bigint; shippingCharged: bigint; fees: bigint; shippingCost: bigint; cost: bigint }

/** What the seller keeps after the platform's fees and shipping, before the cost of the goods. */
export const netReceived = (s: SaleMoney) => s.price + s.shippingCharged - s.fees - s.shippingCost;
/** Profit on a sale: everything received, less fees, shipping and what the goods cost. */
export const saleProfit = (s: SaleMoney) => netReceived(s) - s.cost;

export const CONDITIONS = [
  { value: "NEW", label: "New" },
  { value: "LIKE_NEW", label: "Like new" },
  { value: "USED", label: "Used" },
  { value: "PARTS", label: "For parts" },
] as const;
export const conditionLabel = (c: string | null) => CONDITIONS.find((x) => x.value === c)?.label ?? "";

export type ItemStatus = "ARCHIVED" | "SOLD" | "OUT" | "RESERVED" | "LISTED" | "IN_STOCK";
export const STATUS_LABEL: Record<ItemStatus, string> = {
  ARCHIVED: "Archived", SOLD: "Sold", OUT: "Out of stock", RESERVED: "Reserved", LISTED: "Listed", IN_STOCK: "In stock",
};

/** Where an item stands, from its stock, listings, sales and reservation. */
export function itemStatus(
  i: Pick<Item, "isActive" | "qtyOnHand" | "reservedUntil">,
  counts: { listings: number; sales: number },
  today: Date,
): ItemStatus {
  if (!i.isActive) return "ARCHIVED";
  if (i.qtyOnHand <= 0n) return counts.sales > 0 ? "SOLD" : "OUT";
  if (i.reservedUntil && i.reservedUntil >= toLedgerDate(today)) return "RESERVED";
  return counts.listings > 0 ? "LISTED" : "IN_STOCK";
}

/** Prisma filter for the inventory search box: name, nicknames, SKU, barcode, location, category, brand, notes. */
export function searchWhere(q: string): Prisma.ItemWhereInput {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  return {
    AND: words.map((w) => ({
      OR: (["name", "nicknames", "sku", "barcode", "location", "category", "brand", "notes", "supplierName"] as const)
        .map((f) => ({ [f]: { contains: w, mode: "insensitive" as const } })),
    })),
  };
}

// ---------------------------------------------------------------- accounts

/** Find an account by name, or create it (used for accounts whose detail type is shared with others). */
async function namedAccount(tx: Tx, companyId: string, spec: { name: string; type: Account["type"]; detailType: string; code: string }) {
  const found = await tx.account.findFirst({ where: { companyId, name: spec.name, type: spec.type } });
  if (found) {
    if (!found.isActive) await tx.account.update({ where: { id: found.id }, data: { isActive: true } });
    return found;
  }
  let code = spec.code;
  for (let i = 0; await tx.account.findUnique({ where: { companyId_code: { companyId, code } } }); i++) code = String(Number(spec.code) + i + 1);
  return tx.account.create({ data: { companyId, code, name: spec.name, type: spec.type, detailType: spec.detailType } });
}

/** The three accounts every stock item needs, created from the standard chart if they're missing. */
export async function inventoryAccounts(tx: Tx, companyId: string) {
  const [income, asset, cogs] = await Promise.all([
    ensureAccount(tx, companyId, { detailType: "Sales", type: "INCOME", code: "4000", name: "Sales" }),
    ensureAccount(tx, companyId, { detailType: "Inventory", type: "ASSET", code: "1200", name: "Inventory" }),
    ensureAccount(tx, companyId, { detailType: "Cost of sales", type: "EXPENSE", code: "5000", name: "Cost of goods sold" }),
  ]);
  return { income, asset, cogs };
}

const feesAccount = (tx: Tx, companyId: string) => namedAccount(tx, companyId, { name: "Selling fees", type: "EXPENSE", detailType: "Other expense", code: "6150" });
const shippingExpense = (tx: Tx, companyId: string) => namedAccount(tx, companyId, { name: "Shipping and delivery", type: "EXPENSE", detailType: "Other expense", code: "6160" });
const shippingIncome = (tx: Tx, companyId: string) => namedAccount(tx, companyId, { name: "Shipping income", type: "INCOME", detailType: "Other income", code: "4900" });

/** Accounts a sale's money can land in: bank, cash, or an "Owed by …" asset account. */
export function depositAccounts(companyId: string) {
  return db.account.findMany({
    where: { companyId, isActive: true, type: "ASSET", detailType: { in: [...DEPOSIT_DETAIL_TYPES, "Other current asset"] } },
    orderBy: { code: "asc" }, select: { id: true, code: true, name: true, detailType: true },
  });
}

/** Accounts stock can be paid from, or Opening balance equity for stock you already had. */
export function stockSourceAccounts(companyId: string) {
  return db.account.findMany({
    where: { companyId, isActive: true, OR: [{ type: "ASSET", detailType: { in: DEPOSIT_DETAIL_TYPES } }, { type: "LIABILITY", detailType: "Credit card" }] },
    orderBy: { code: "asc" }, select: { id: true, code: true, name: true },
  });
}

async function depositFor(tx: Tx, companyId: string, id: string) {
  const a = await activeAccount(tx, companyId, id, "where the money goes");
  if (a.type !== "ASSET" || ![...DEPOSIT_DETAIL_TYPES, "Other current asset"].includes(a.detailType)) {
    throw new LedgerError(`${a.name} can't receive sales money. Choose a bank, cash or "Owed by" account.`);
  }
  return a;
}

// ---------------------------------------------------------------- channels

export interface ChannelInput {
  name: string;
  color?: string;
  feeBasisPoints?: number;
  feeFixed?: bigint;
  /** "owed": money waits with the platform in an "Owed by <name>" account; otherwise an account id or null. */
  deposit?: "owed" | string | null;
  isActive?: boolean;
}

export async function saveChannel(companyId: string, actor: Actor, input: ChannelInput, id?: string) {
  const name = input.name.trim();
  if (!name || name.length > 40) throw new LedgerError("Give the channel a name of up to 40 characters.");
  if (input.color && !/^#[0-9a-fA-F]{6}$/.test(input.color)) throw new LedgerError("Choose a colour.");
  if ((input.feeBasisPoints ?? 0) < 0 || (input.feeBasisPoints ?? 0) > 10000) throw new LedgerError("The fee percentage must be between 0 and 100.");
  if ((input.feeFixed ?? 0n) < 0n) throw new LedgerError("The fixed fee can't be negative.");
  return db.$transaction(async (tx) => {
    const clash = await tx.salesChannel.findFirst({ where: { companyId, name: { equals: name, mode: "insensitive" }, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a channel called ${clash.name}.`);
    let depositAccountId: string | null | undefined = undefined;
    if (input.deposit === "owed") depositAccountId = (await namedAccount(tx, companyId, { name: `Owed by ${name}`, type: "ASSET", detailType: "Other current asset", code: "1150" })).id;
    else if (input.deposit) depositAccountId = (await depositFor(tx, companyId, input.deposit)).id;
    else if (input.deposit === null) depositAccountId = null;
    const data = {
      name, ...(input.color ? { color: input.color } : {}),
      ...(input.feeBasisPoints !== undefined ? { feeBasisPoints: input.feeBasisPoints } : {}),
      ...(input.feeFixed !== undefined ? { feeFixed: input.feeFixed } : {}),
      ...(depositAccountId !== undefined ? { depositAccountId } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    };
    if (!id) {
      const position = (await tx.salesChannel.count({ where: { companyId } }));
      const c = await tx.salesChannel.create({ data: { ...data, companyId, position } });
      await audit(tx, companyId, actor, { action: "channel.create", entityType: "SalesChannel", entityId: c.id, summary: `Added sales channel ${c.name}`, after: c });
      return c;
    }
    const before = await tx.salesChannel.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Channel not found.");
    const after = await tx.salesChannel.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "channel.update", entityType: "SalesChannel", entityId: id, summary: `Updated sales channel ${after.name}`, before, after });
    return after;
  });
}

/** Move a channel up or down the list (the order tick boxes and dashboard cards appear in). */
export async function moveChannel(companyId: string, id: string, dir: "up" | "down") {
  return db.$transaction(async (tx) => {
    const all = await tx.salesChannel.findMany({ where: { companyId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    const i = all.findIndex((c) => c.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]];
    for (const [n, c] of all.entries()) if (c.position !== n) await tx.salesChannel.update({ where: { id: c.id }, data: { position: n } });
  });
}

/** Delete a channel that was never sold on; one with sales can only be hidden. */
export async function deleteChannel(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const c = await tx.salesChannel.findFirst({ where: { id, companyId } });
    if (!c) throw new LedgerError("Channel not found.");
    if (await tx.channelSale.count({ where: { channelId: id } })) throw new LedgerError(`${c.name} has sales, so it can't be deleted. Hide it instead.`);
    await tx.salesChannel.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "channel.delete", entityType: "SalesChannel", entityId: id, summary: `Deleted sales channel ${c.name}`, before: c });
  });
}

export const activeChannels = (companyId: string) =>
  db.salesChannel.findMany({ where: { companyId, isActive: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });

// ---------------------------------------------------------------- items

export interface SellerDetails {
  name: string;
  nicknames?: string | null;
  sku?: string | null;
  barcode?: string | null;
  category?: string | null;
  brand?: string | null;
  condition?: string | null;
  description?: string | null;
  salesPrice?: bigint | null;
  retailPrice?: bigint | null;
  minPrice?: bigint | null;
  purchaseCost?: bigint | null;
  location?: string | null;
  supplierName?: string | null;
  purchaseDate?: Date | null;
  notes?: string | null;
  reorderPoint?: bigint | null;
  reservedFor?: string | null;
  reservedUntil?: Date | null;
  taxable?: boolean;
}

export interface NewStock {
  /** Thousandths. */
  quantity: bigint;
  /** Cost per whole unit, minor units. */
  unitCost: bigint;
  /** "opening" for stock you already had, or the bank, cash or credit card account it was paid from. */
  source: "opening" | string;
  date: Date;
}

function checkDetails(d: SellerDetails) {
  const name = d.name.trim();
  if (!name || name.length > 100) throw new LedgerError("Give the item a name of up to 100 characters.");
  if (d.condition && !CONDITIONS.some((c) => c.value === d.condition)) throw new LedgerError("Choose a condition.");
  for (const [k, label] of [["salesPrice", "Sale price"], ["retailPrice", "Retail price"], ["minPrice", "Lowest price"], ["purchaseCost", "Cost"]] as const) {
    if ((d[k] ?? 0n) < 0n) throw new LedgerError(`${label} can't be negative.`);
  }
  if (d.minPrice != null && d.salesPrice != null && d.minPrice > d.salesPrice) throw new LedgerError("The lowest price you'll accept is above the sale price.");
  if (d.reorderPoint != null && d.reorderPoint < 0n) throw new LedgerError("The reorder point can't be negative.");
  const t = (s?: string | null, n = 200) => (s?.trim() ? s.trim().slice(0, n) : null);
  return {
    name, nicknames: t(d.nicknames, 300), sku: t(d.sku, 60), barcode: t(d.barcode, 60), category: t(d.category, 60), brand: t(d.brand, 60),
    condition: d.condition || null, description: t(d.description, 2000), salesPrice: d.salesPrice ?? null, retailPrice: d.retailPrice ?? null,
    minPrice: d.minPrice ?? null, purchaseCost: d.purchaseCost ?? null, location: t(d.location, 80), supplierName: t(d.supplierName, 100),
    purchaseDate: d.purchaseDate ? toLedgerDate(d.purchaseDate) : null, notes: t(d.notes, 2000), reorderPoint: d.reorderPoint ?? null,
    reservedFor: t(d.reservedFor, 100), reservedUntil: d.reservedUntil ? toLedgerDate(d.reservedUntil) : null,
    ...(d.taxable !== undefined ? { taxable: d.taxable } : {}),
  };
}

/** Put stock on the shelf and post it: debit Inventory, credit where it came from. */
export async function receiveStockTx(tx: Tx, companyId: string, actor: Actor, item: Pick<Item, "id" | "name" | "assetAccountId">, s: NewStock) {
  if (s.quantity <= 0n) throw new LedgerError("Enter how many you're adding.");
  if (s.unitCost < 0n) throw new LedgerError("The cost can't be negative.");
  const value = (s.unitCost * s.quantity + ONE / 2n) / ONE;
  const offset = s.source === "opening"
    ? await ensureAccount(tx, companyId, { detailType: "Opening balance equity", type: "EQUITY", code: "3999", name: "Opening balance equity" })
    : await activeAccount(tx, companyId, s.source, "where the stock was paid from");
  if (s.source !== "opening" && !PAYMENT_DETAIL_TYPES.includes(offset.detailType)) throw new LedgerError("Stock can be paid from a bank, cash or credit card account.");
  await stockIn(tx, item.id, s.quantity, value);
  const label = `${s.source === "opening" ? "Opening stock" : "Bought stock"} · ${item.name}`;
  // Free stock (a gift, a freebie) has nothing to post, so it goes on the shelf without an entry.
  if (value === 0n) return null;
  const entry = await postEntryTx(tx, companyId, actor, {
    date: s.date, memo: label, source: "inventory",
    lines: [
      { accountId: item.assetAccountId!, debit: value, credit: 0n, description: label },
      { accountId: offset.id, debit: 0n, credit: value, description: label },
    ],
  });
  return tx.inventoryAdjustment.create({
    data: { companyId, itemId: item.id, date: toLedgerDate(s.date), quantityDelta: s.quantity, valueDelta: value, offsetAccountId: offset.id, memo: label, journalEntryId: entry.id, createdById: actor.userId },
  });
}

/** Add an item to sell: its details, its opening stock and the channels it's listed on. */
export async function createSellerItem(companyId: string, actor: Actor, details: SellerDetails, stock: NewStock | null, channelIds: string[] = []) {
  const d = checkDetails(details);
  return db.$transaction(async (tx) => {
    if (await tx.item.findFirst({ where: { companyId, name: d.name } })) throw new LedgerError(`There's already an item called "${d.name}".`);
    const acc = await inventoryAccounts(tx, companyId);
    const item = await tx.item.create({
      data: { ...d, purchaseCost: d.purchaseCost ?? stock?.unitCost ?? null, companyId, type: "INVENTORY", incomeAccountId: acc.income.id, expenseAccountId: acc.cogs.id, assetAccountId: acc.asset.id },
    });
    if (stock && stock.quantity > 0n) await receiveStockTx(tx, companyId, actor, item, stock);
    await setListingsTx(tx, companyId, item.id, channelIds);
    await audit(tx, companyId, actor, { action: "item.create", entityType: "Item", entityId: item.id, summary: `Added ${item.name} to inventory${stock ? ` (${formatQuantity(stock.quantity)} in stock)` : ""}`, after: item });
    return item;
  });
}

export async function updateSellerItem(companyId: string, actor: Actor, id: string, details: SellerDetails) {
  const d = checkDetails(details);
  return db.$transaction(async (tx) => {
    const before = await tx.item.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Item not found.");
    if (await tx.item.findFirst({ where: { companyId, name: d.name, NOT: { id } } })) throw new LedgerError(`There's already an item called "${d.name}".`);
    const after = await tx.item.update({ where: { id }, data: d });
    await audit(tx, companyId, actor, { action: "item.update", entityType: "Item", entityId: id, summary: `Updated ${after.name}`, before, after });
    return after;
  });
}

/** Add more of an item you already have. */
export async function addStock(companyId: string, actor: Actor, itemId: string, s: NewStock) {
  return db.$transaction(async (tx) => {
    const item = await tx.item.findFirst({ where: { id: itemId, companyId } });
    if (!item || item.type !== "INVENTORY" || !item.assetAccountId) throw new LedgerError("Choose an item whose stock is tracked.");
    await receiveStockTx(tx, companyId, actor, item, s);
    if (!item.isActive) await tx.item.update({ where: { id: item.id }, data: { isActive: true } });
    await audit(tx, companyId, actor, { action: "inventory.add", entityType: "Item", entityId: item.id, summary: `Added ${formatQuantity(s.quantity)} ${item.name} to stock` });
  });
}

async function setListingsTx(tx: Tx, companyId: string, itemId: string, channelIds: string[], urls: Record<string, string> = {}) {
  const valid = channelIds.length ? await tx.salesChannel.findMany({ where: { companyId, id: { in: channelIds } }, select: { id: true } }) : [];
  const keep = new Set(valid.map((c) => c.id));
  await tx.itemListing.deleteMany({ where: { itemId, channelId: { notIn: [...keep] } } });
  for (const channelId of keep) {
    const url = urls[channelId]?.trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) throw new LedgerError("A listing link must start with http:// or https://.");
    await tx.itemListing.upsert({
      where: { itemId_channelId: { itemId, channelId } },
      create: { itemId, channelId, url: url || null },
      update: url !== undefined ? { url: url || null } : {},
    });
  }
}

/** Tick and untick channels on one item, with optional listing links. */
export async function setListings(companyId: string, actor: Actor, itemId: string, channelIds: string[], urls: Record<string, string> = {}) {
  return db.$transaction(async (tx) => {
    const item = await tx.item.findFirst({ where: { id: itemId, companyId } });
    if (!item) throw new LedgerError("Item not found.");
    await setListingsTx(tx, companyId, itemId, channelIds, urls);
    await audit(tx, companyId, actor, { action: "item.listings", entityType: "Item", entityId: itemId, summary: `Updated where ${item.name} is listed` });
  });
}

// ---------------------------------------------------------------- selling

export interface SaleInput {
  itemId: string;
  channelId: string;
  soldAt: Date;
  /** Thousandths. */
  quantity: bigint;
  /** Total price for the quantity sold, minor units. */
  price: bigint;
  shippingCharged?: bigint;
  /** Null uses the channel's default fees. */
  fees?: bigint | null;
  shippingCost?: bigint;
  depositAccountId?: string | null;
  buyer?: string | null;
  orderNumber?: string | null;
  note?: string | null;
}

export async function markSold(companyId: string, actor: Actor, input: SaleInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const item = await tx.item.findFirst({ where: { id: input.itemId, companyId } });
    if (!item || item.type !== "INVENTORY") throw new LedgerError("Choose an item whose stock is tracked.");
    if (!item.isActive) throw new LedgerError(`${item.name} is archived. Restore it before selling it.`);
    const ch = await tx.salesChannel.findFirst({ where: { id: input.channelId, companyId } });
    if (!ch) throw new LedgerError("Choose where it sold.");
    if (input.quantity <= 0n) throw new LedgerError("Enter how many sold.");
    if (input.price < 0n) throw new LedgerError("The sold price can't be negative.");
    const shippingCharged = input.shippingCharged ?? 0n, shippingCost = input.shippingCost ?? 0n;
    const fees = input.fees ?? channelFee(ch, input.price + shippingCharged);
    if (fees < 0n || shippingCharged < 0n || shippingCost < 0n) throw new LedgerError("Fees and shipping can't be negative.");
    if (input.soldAt.getTime() > Date.now() + 86_400_000) throw new LedgerError("The sale date is in the future.");
    const depositId = input.depositAccountId || ch.depositAccountId
      || (await tx.account.findFirst({ where: { companyId, isActive: true, type: "ASSET", detailType: { in: DEPOSIT_DETAIL_TYPES } }, orderBy: { code: "asc" } }))?.id;
    if (!depositId) throw new LedgerError("Choose where the money goes (a bank or cash account).");
    const deposit = await depositFor(tx, companyId, depositId);
    if (!item.incomeAccountId || !item.expenseAccountId || !item.assetAccountId) throw new LedgerError(`${item.name} needs income, inventory and cost of goods sold accounts.`);

    const cost = await stockOut(tx, item, input.quantity);
    const m: SaleMoney = { price: input.price, shippingCharged, fees, shippingCost, cost };
    const net = netReceived(m);
    const label = `Sold ${formatQuantity(input.quantity)} × ${item.name} on ${ch.name}${input.orderNumber ? ` · order ${input.orderNumber}` : ""}`;
    const lines: LineInput[] = [];
    if (net !== 0n) lines.push({ accountId: deposit.id, debit: net > 0n ? net : 0n, credit: net < 0n ? -net : 0n, description: label });
    if (fees) lines.push({ accountId: (await feesAccount(tx, companyId)).id, debit: fees, credit: 0n, description: `${ch.name} fees · ${item.name}` });
    if (shippingCost) lines.push({ accountId: (await shippingExpense(tx, companyId)).id, debit: shippingCost, credit: 0n, description: `Shipping · ${item.name}` });
    if (input.price) lines.push({ accountId: item.incomeAccountId, debit: 0n, credit: input.price, description: label });
    if (shippingCharged) lines.push({ accountId: (await shippingIncome(tx, companyId)).id, debit: 0n, credit: shippingCharged, description: `Shipping charged · ${item.name}` });
    lines.push(...cogsLines([{ item, cost }], item.name));
    if (lines.length < 2) throw new LedgerError("This sale has no amounts to record.");
    const entry = await postEntryTx(tx, companyId, actor, { date: input.soldAt, memo: label, source: "channel-sale", lines });
    if (item.reservedUntil || item.reservedFor) await tx.item.update({ where: { id: item.id }, data: { reservedFor: null, reservedUntil: null } });
    const sale = await tx.channelSale.create({
      data: {
        companyId, itemId: item.id, channelId: ch.id, soldAt: input.soldAt, quantity: input.quantity, price: input.price,
        shippingCharged, fees, shippingCost, cost, buyer: input.buyer?.trim().slice(0, 100) || null,
        orderNumber: input.orderNumber?.trim().slice(0, 60) || null, note: input.note?.trim().slice(0, 500) || null,
        depositAccountId: deposit.id, journalEntryId: entry.id, createdById: actor.userId,
      },
    });
    await audit(tx, companyId, actor, {
      action: "inventory.sold", entityType: "ChannelSale", entityId: sale.id,
      summary: `${label} for ${money(input.price, home)} (profit ${money(saleProfit(m), home)})`, after: sale,
    });
    return { sale, profit: saleProfit(m), belowMin: item.minPrice != null && input.quantity > 0n && (input.price * ONE) / input.quantity < item.minPrice };
  });
}

/** Undo a sale recorded by mistake: the stock goes back and the entry is reversed. */
export async function undoSale(companyId: string, actor: Actor, saleId: string) {
  return db.$transaction(async (tx) => {
    const s = await tx.channelSale.findFirst({ where: { id: saleId, companyId }, include: { item: true, channel: true } });
    if (!s) throw new LedgerError("Sale not found.");
    if (s.status === "VOID") throw new LedgerError("This sale was already undone.");
    await reverseEntryTx(tx, companyId, actor, s.journalEntryId, { memo: `Undo sale · ${s.item.name} on ${s.channel.name}` });
    await stockIn(tx, s.itemId, s.quantity, s.cost);
    await tx.channelSale.update({ where: { id: s.id }, data: { status: "VOID" } });
    if (!s.item.isActive) await tx.item.update({ where: { id: s.itemId }, data: { isActive: true } });
    await audit(tx, companyId, actor, { action: "inventory.unsold", entityType: "ChannelSale", entityId: s.id, summary: `Undid the sale of ${s.item.name} on ${s.channel.name}; it's back in stock` });
    return s;
  });
}

// ---------------------------------------------------------------- removing items

export const WRITE_OFF_REASONS = ["Lost", "Damaged", "Donated", "Stolen", "Used ourselves", "Other"] as const;

/** Take items out of stock that won't be sold, posting their cost as a loss. */
export async function writeOff(companyId: string, actor: Actor, itemId: string, reason: string, quantity?: bigint | null, date = new Date()) {
  return db.$transaction(async (tx) => {
    const item = await tx.item.findFirst({ where: { id: itemId, companyId } });
    if (!item || item.type !== "INVENTORY" || !item.assetAccountId) throw new LedgerError("Choose an item whose stock is tracked.");
    const qty = quantity ?? item.qtyOnHand;
    if (qty <= 0n) throw new LedgerError(`There's no ${item.name} in stock to write off.`);
    const offset = await ensureAccount(tx, companyId, { detailType: "Inventory adjustments", type: "EXPENSE", code: "5900", name: "Inventory adjustments" });
    const value = await stockOut(tx, item, qty);
    const label = `Write-off (${reason || "Other"}) · ${item.name}`;
    let journalEntryId: string | null = null;
    if (value > 0n) {
      journalEntryId = (await postEntryTx(tx, companyId, actor, {
        date, memo: label, source: "inventory",
        lines: [
          { accountId: offset.id, debit: value, credit: 0n, description: label },
          { accountId: item.assetAccountId, debit: 0n, credit: value, description: label },
        ],
      })).id;
      await tx.inventoryAdjustment.create({ data: { companyId, itemId: item.id, date: toLedgerDate(date), quantityDelta: -qty, valueDelta: -value, offsetAccountId: offset.id, memo: label, journalEntryId, createdById: actor.userId } });
    }
    await audit(tx, companyId, actor, { action: "inventory.write-off", entityType: "Item", entityId: item.id, summary: `Wrote off ${formatQuantity(qty)} ${item.name}: ${reason || "Other"}` });
    return { quantity: qty, value };
  });
}

/** Hide items (or bring them back). Their history stays. */
export async function setArchived(companyId: string, actor: Actor, ids: string[], archived: boolean) {
  const r = await db.item.updateMany({ where: { companyId, id: { in: ids } }, data: { isActive: !archived } });
  if (r.count) await audit(db, companyId, actor, { action: archived ? "item.archive" : "item.unarchive", entityType: "Item", entityId: ids[0], summary: `${archived ? "Archived" : "Restored"} ${r.count} item${r.count === 1 ? "" : "s"}` });
  return r.count;
}

/**
 * Delete an item added by mistake. Refused once it's been bought or sold through a document or sale:
 * archive or write it off instead. Its own stock entries are reversed, so the books forget it too.
 */
export async function deleteItem(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const item = await tx.item.findFirst({
      where: { id, companyId },
      include: { _count: { select: { invoiceLines: true, estimateLines: true, receiptLines: true, creditLines: true, poLines: true, billLines: true, expenseLines: true, vendorCreditLines: true, timeEntries: true, channelSales: true } } },
    });
    if (!item) throw new LedgerError("Item not found.");
    const used = Object.values(item._count).reduce((a, b) => a + b, 0);
    if (used > 0) throw new LedgerError(`${item.name} has been bought or sold, so it can't be deleted. Archive it, or write it off if it's gone.`);
    const adjustments = await tx.inventoryAdjustment.findMany({ where: { itemId: id } });
    for (const a of adjustments) if (a.status === "POSTED") await reverseEntryTx(tx, companyId, actor, a.journalEntryId, { memo: `Deleted item · ${item.name}` });
    await tx.inventoryAdjustment.deleteMany({ where: { itemId: id } });
    await tx.attachment.deleteMany({ where: { companyId, entityType: "item", entityId: id } });
    await tx.item.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "item.delete", entityType: "Item", entityId: id, summary: `Deleted ${item.name}${adjustments.length ? " and reversed its stock entries" : ""}`, before: item });
    return item;
  });
}

// ---------------------------------------------------------------- bulk

export type BulkAction =
  | { kind: "archive" } | { kind: "restore" }
  | { kind: "price"; price: bigint }
  | { kind: "location"; location: string }
  | { kind: "list"; channelId: string } | { kind: "unlist"; channelId: string };

export async function bulkUpdate(companyId: string, actor: Actor, ids: string[], action: BulkAction) {
  if (ids.length === 0) throw new LedgerError("Tick at least one item.");
  if (ids.length > 500) throw new LedgerError("Choose up to 500 items at a time.");
  const owned = (await db.item.findMany({ where: { companyId, id: { in: ids } }, select: { id: true } })).map((i) => i.id);
  if (action.kind === "archive" || action.kind === "restore") return setArchived(companyId, actor, owned, action.kind === "archive");
  return db.$transaction(async (tx) => {
    let summary: string;
    if (action.kind === "price") {
      if (action.price < 0n) throw new LedgerError("The price can't be negative.");
      await tx.item.updateMany({ where: { id: { in: owned } }, data: { salesPrice: action.price } });
      summary = "Changed the sale price";
    } else if (action.kind === "location") {
      await tx.item.updateMany({ where: { id: { in: owned } }, data: { location: action.location.trim().slice(0, 80) || null } });
      summary = `Moved to ${action.location.trim() || "no location"}`;
    } else {
      const ch = await tx.salesChannel.findFirst({ where: { id: action.channelId, companyId } });
      if (!ch) throw new LedgerError("Choose a channel.");
      if (action.kind === "list") {
        await tx.itemListing.createMany({ data: owned.map((itemId) => ({ itemId, channelId: ch.id })), skipDuplicates: true });
        summary = `Listed on ${ch.name}`;
      } else {
        await tx.itemListing.deleteMany({ where: { channelId: ch.id, itemId: { in: owned } } });
        summary = `Taken off ${ch.name}`;
      }
    }
    await audit(tx, companyId, actor, { action: "item.bulk", entityType: "Item", entityId: owned[0] ?? companyId, summary: `${summary} for ${owned.length} item${owned.length === 1 ? "" : "s"}` });
    return owned.length;
  });
}
