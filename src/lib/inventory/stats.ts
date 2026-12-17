// Numbers for the inventory page cards, the dashboard channel cards and the selling reports.
import { db } from "../db";
import { toLedgerDate } from "../ledger/validate";
import { saleProfit } from "./selling";

const ONE = 1000n;
const DAY = 86_400_000;

export interface Period { from: Date; to: Date }

/** Named date ranges for the dashboard picker. `to` is the end of the last day (inclusive). */
export function periodOf(name: string | undefined, now = new Date(), custom?: { from?: string; to?: string }): Period & { name: string; label: string } {
  const d = (y: number, m: number, day: number) => new Date(Date.UTC(y, m, day));
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), day = now.getUTCDate();
  const end = (x: Date) => new Date(x.getTime() + DAY - 1);
  switch (name) {
    case "today": return { name, label: "Today", from: d(y, m, day), to: end(d(y, m, day)) };
    case "week": { const dow = (now.getUTCDay() + 6) % 7; return { name, label: "This week", from: d(y, m, day - dow), to: end(d(y, m, day)) }; }
    case "quarter": return { name, label: "This quarter", from: d(y, m - (m % 3), 1), to: end(d(y, m, day)) };
    case "year": return { name, label: "This year", from: d(y, 0, 1), to: end(d(y, m, day)) };
    case "custom": {
      const f = custom?.from && /^\d{4}-\d{2}-\d{2}$/.test(custom.from) ? new Date(custom.from + "T00:00:00Z") : d(y, m, 1);
      const t = custom?.to && /^\d{4}-\d{2}-\d{2}$/.test(custom.to) ? new Date(custom.to + "T00:00:00Z") : d(y, m, day);
      return { name, label: "Custom", from: f <= t ? f : t, to: end(f <= t ? t : f) };
    }
    default: return { name: "month", label: "This month", from: d(y, m, 1), to: end(d(y, m, day)) };
  }
}

/** The same length of time just before a period, for "▲ 18% vs last period". */
export function previousPeriod(p: Period): Period {
  const len = p.to.getTime() - p.from.getTime() + 1;
  return { from: new Date(p.from.getTime() - len), to: new Date(p.from.getTime() - 1) };
}

/** Percentage change, or null when there's nothing to compare with. */
export function change(now: bigint, before: bigint): number | null {
  if (before === 0n) return null;
  return Number(((now - before) * 1000n) / (before < 0n ? -before : before)) / 10;
}

// ---------------------------------------------------------------- inventory page

export async function inventorySummary(companyId: string, now = new Date(), slowDays = 60) {
  const items = await db.item.findMany({
    where: { companyId, type: "INVENTORY", isActive: true },
    select: { id: true, qtyOnHand: true, stockValue: true, salesPrice: true, minPrice: true, reorderPoint: true, location: true, purchaseDate: true, createdAt: true, reservedUntil: true, _count: { select: { listings: true, channelSales: true } } },
  });
  const inStock = items.filter((i) => i.qtyOnHand > 0n);
  const today = toLedgerDate(now);
  const slowCutoff = new Date(today.getTime() - slowDays * DAY);
  const atAsk = inStock.reduce((s, i) => s + ((i.salesPrice ?? 0n) * i.qtyOnHand) / ONE, 0n);
  const atCost = inStock.reduce((s, i) => s + i.stockValue, 0n);
  const p = periodOf("month", now), prev = previousPeriod(p);
  const [month, last] = await Promise.all([salesTotals(companyId, p), salesTotals(companyId, prev)]);
  const photos = new Set((await db.attachment.findMany({ where: { companyId, entityType: "item", mimeType: { startsWith: "image/" } }, select: { entityId: true } })).map((a) => a.entityId));
  return {
    products: inStock.length,
    units: inStock.reduce((s, i) => s + i.qtyOnHand, 0n),
    atCost, atAsk, expectedProfit: atAsk - atCost,
    listed: inStock.filter((i) => i._count.listings > 0).length,
    notListed: inStock.filter((i) => i._count.listings === 0).length,
    low: items.filter((i) => i.reorderPoint != null && i.qtyOnHand <= i.reorderPoint).length,
    slow: inStock.filter((i) => (i.purchaseDate ?? i.createdAt) < slowCutoff).length,
    missing: inStock.filter((i) => i.salesPrice == null || !i.location || !photos.has(i.id)).length,
    reserved: inStock.filter((i) => i.reservedUntil && i.reservedUntil >= today).length,
    belowMin: await belowMinCount(companyId, p),
    month, last, slowDays,
  };
}

async function belowMinCount(companyId: string, p: Period) {
  const sales = await db.channelSale.findMany({ where: { companyId, status: "POSTED", soldAt: { gte: p.from, lte: p.to }, item: { minPrice: { not: null } } }, select: { price: true, quantity: true, item: { select: { minPrice: true } } } });
  return sales.filter((s) => (s.price * ONE) / s.quantity < s.item.minPrice!).length;
}

export async function salesTotals(companyId: string, p: Period, channelId?: string) {
  const rows = await db.channelSale.findMany({
    where: { companyId, status: "POSTED", soldAt: { gte: p.from, lte: p.to }, ...(channelId ? { channelId } : {}) },
    select: { price: true, shippingCharged: true, fees: true, shippingCost: true, cost: true, quantity: true },
  });
  return {
    count: rows.length,
    units: rows.reduce((s, r) => s + r.quantity, 0n),
    sales: rows.reduce((s, r) => s + r.price, 0n),
    fees: rows.reduce((s, r) => s + r.fees, 0n),
    profit: rows.reduce((s, r) => s + saleProfit(r), 0n),
  };
}

// ---------------------------------------------------------------- dashboard channel cards

export async function channelCards(companyId: string, p: Period, now = new Date()) {
  const channels = await db.salesChannel.findMany({ where: { companyId, isActive: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  if (channels.length === 0) return { cards: [], best: null, owed: [] as { name: string; balance: bigint }[] };
  const prev = previousPeriod(p);
  const trendFrom = new Date(toLedgerDate(now).getTime() - 29 * DAY);
  const [sales, prevSales, trendSales, listed] = await Promise.all([
    db.channelSale.findMany({ where: { companyId, status: "POSTED", soldAt: { gte: p.from, lte: p.to } }, select: { channelId: true, price: true, shippingCharged: true, fees: true, shippingCost: true, cost: true, quantity: true, soldAt: true, item: { select: { purchaseDate: true, createdAt: true } } } }),
    db.channelSale.groupBy({ by: ["channelId"], where: { companyId, status: "POSTED", soldAt: { gte: prev.from, lte: prev.to } }, _sum: { price: true } }),
    db.channelSale.findMany({ where: { companyId, status: "POSTED", soldAt: { gte: trendFrom } }, select: { channelId: true, price: true, soldAt: true } }),
    db.itemListing.groupBy({ by: ["channelId"], where: { item: { companyId, isActive: true, qtyOnHand: { gt: 0 } } }, _count: true }),
  ]);
  const cards = channels.map((c) => {
    const mine = sales.filter((s) => s.channelId === c.id);
    const total = mine.reduce((s, r) => s + r.price, 0n);
    const before = prevSales.find((x) => x.channelId === c.id)?._sum.price ?? 0n;
    const days = mine.map((s) => Math.max(0, Math.round((s.soldAt.getTime() - (s.item.purchaseDate ?? s.item.createdAt).getTime()) / DAY)));
    const trend = Array.from({ length: 30 }, (_, i) => {
      const day = trendFrom.getTime() + i * DAY;
      return trendSales.filter((s) => s.channelId === c.id && s.soldAt.getTime() >= day && s.soldAt.getTime() < day + DAY).reduce((a, s) => a + s.price, 0n);
    });
    return {
      id: c.id, name: c.name, color: c.color,
      sales: total, items: mine.reduce((s, r) => s + r.quantity, 0n),
      profit: mine.reduce((s, r) => s + saleProfit(r), 0n),
      fees: mine.reduce((s, r) => s + r.fees, 0n),
      listedNow: listed.find((l) => l.channelId === c.id)?._count ?? 0,
      avgDays: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
      change: change(total, before), trend,
    };
  });
  const best = cards.filter((c) => c.profit > 0n).sort((a, b) => (b.profit > a.profit ? 1 : -1))[0] ?? null;
  const owedIds = channels.map((c) => c.depositAccountId).filter((x): x is string => !!x);
  const owedAccounts = owedIds.length ? await db.account.findMany({ where: { id: { in: owedIds }, detailType: "Other current asset" }, select: { id: true, name: true } }) : [];
  const owed = await Promise.all(owedAccounts.map(async (a) => {
    const t = await db.journalLine.aggregate({ where: { accountId: a.id }, _sum: { debit: true, credit: true } });
    return { name: a.name, balance: (t._sum.debit ?? 0n) - (t._sum.credit ?? 0n) };
  }));
  return { cards, best, owed: owed.filter((o) => o.balance !== 0n) };
}

// ---------------------------------------------------------------- reports

export async function profitByChannel(companyId: string, p: Period) {
  const rows = await db.channelSale.findMany({ where: { companyId, status: "POSTED", soldAt: { gte: p.from, lte: p.to } }, include: { channel: { select: { name: true } } } });
  const by = new Map<string, { name: string; count: number; sales: bigint; shipping: bigint; fees: bigint; shippingCost: bigint; cost: bigint; profit: bigint }>();
  for (const r of rows) {
    const x = by.get(r.channelId) ?? { name: r.channel.name, count: 0, sales: 0n, shipping: 0n, fees: 0n, shippingCost: 0n, cost: 0n, profit: 0n };
    x.count++; x.sales += r.price; x.shipping += r.shippingCharged; x.fees += r.fees; x.shippingCost += r.shippingCost; x.cost += r.cost; x.profit += saleProfit(r);
    by.set(r.channelId, x);
  }
  return [...by.values()].sort((a, b) => (b.profit > a.profit ? 1 : b.profit < a.profit ? -1 : 0));
}

export async function salesByCategory(companyId: string, p: Period) {
  const rows = await db.channelSale.findMany({ where: { companyId, status: "POSTED", soldAt: { gte: p.from, lte: p.to } }, include: { item: { select: { category: true } } } });
  const by = new Map<string, { name: string; units: bigint; sales: bigint; profit: bigint }>();
  for (const r of rows) {
    const k = r.item.category || "Uncategorised";
    const x = by.get(k) ?? { name: k, units: 0n, sales: 0n, profit: 0n };
    x.units += r.quantity; x.sales += r.price; x.profit += saleProfit(r);
    by.set(k, x);
  }
  return [...by.values()].sort((a, b) => (b.sales > a.sales ? 1 : -1));
}

export async function agedStock(companyId: string, now = new Date()) {
  const today = toLedgerDate(now).getTime();
  const items = await db.item.findMany({ where: { companyId, type: "INVENTORY", isActive: true, qtyOnHand: { gt: 0 } }, select: { id: true, name: true, location: true, qtyOnHand: true, stockValue: true, salesPrice: true, purchaseDate: true, createdAt: true, _count: { select: { listings: true } } } });
  return items.map((i) => ({ ...i, days: Math.max(0, Math.floor((today - (i.purchaseDate ?? i.createdAt).getTime()) / DAY)) })).sort((a, b) => b.days - a.days);
}

export const AGE_BUCKETS = [[0, 30, "Under 30 days"], [30, 60, "30–59 days"], [60, 90, "60–89 days"], [90, 180, "90–179 days"], [180, Infinity, "180 days or more"]] as const;

export async function timeToSell(companyId: string, p: Period) {
  const rows = await db.channelSale.findMany({ where: { companyId, status: "POSTED", soldAt: { gte: p.from, lte: p.to } }, include: { channel: { select: { name: true } }, item: { select: { name: true, purchaseDate: true, createdAt: true } } }, orderBy: { soldAt: "desc" } });
  return rows.map((r) => ({ id: r.id, name: r.item.name, channel: r.channel.name, soldAt: r.soldAt, price: r.price, days: Math.max(0, Math.round((r.soldAt.getTime() - (r.item.purchaseDate ?? r.item.createdAt).getTime()) / DAY)) }));
}

export async function stockByLocation(companyId: string) {
  const items = await db.item.findMany({ where: { companyId, type: "INVENTORY", isActive: true, qtyOnHand: { gt: 0 } }, select: { location: true, qtyOnHand: true, stockValue: true, salesPrice: true } });
  const by = new Map<string, { name: string; products: number; units: bigint; cost: bigint; asking: bigint }>();
  for (const i of items) {
    const k = i.location || "No location";
    const x = by.get(k) ?? { name: k, products: 0, units: 0n, cost: 0n, asking: 0n };
    x.products++; x.units += i.qtyOnHand; x.cost += i.stockValue; x.asking += ((i.salesPrice ?? 0n) * i.qtyOnHand) / ONE;
    by.set(k, x);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
