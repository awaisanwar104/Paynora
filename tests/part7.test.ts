import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, trialBalance } from "@/lib/ledger/service";
import {
  addStock, bulkUpdate, channelFee, createSellerItem, deleteChannel, deleteItem, formatPercent, itemStatus, markSold, parsePercent,
  saleProfit, saveChannel, searchWhere, setListings, undoSale, writeOff,
} from "@/lib/inventory/selling";
import { channelCards, change, inventorySummary, periodOf, previousPeriod, profitByChannel } from "@/lib/inventory/stats";
import { exportInventoryCsv, guessInventoryColumns, parseDateCell, previewInventoryImport, runInventoryImport } from "@/lib/inventory/import";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
let bankId: string;
const balanced = async () => expect((await trialBalance(companyId)).balanced).toBe(true);
const balanceOf = async (name: string) => (await accountBalances(companyId)).find((b) => b.name === name)?.balance ?? 0n;

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "p7@paynora.test", name: "Sam", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "Resale Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Retail" })).id;
  bankId = (await db.account.findFirstOrThrow({ where: { companyId, detailType: "Bank" } })).id;
});
afterAll(async () => db.$disconnect());

describe("selling helpers", () => {
  it("works out fees, profit and percentages without floats", () => {
    expect(channelFee({ feeBasisPoints: 1325, feeFixed: 30n }, 10000n)).toBe(1355n); // 13.25% of $100 + $0.30
    expect(channelFee({ feeBasisPoints: 1325, feeFixed: 30n }, 0n)).toBe(0n);
    expect(parsePercent("13.25")).toBe(1325);
    expect(parsePercent("8%")).toBe(800);
    expect(() => parsePercent("150")).toThrow();
    expect(formatPercent(1325)).toBe("13.25%");
    expect(formatPercent(1250)).toBe("12.5%");
    expect(formatPercent(800)).toBe("8%");
    expect(saleProfit({ price: 7500n, shippingCharged: 1000n, fees: 1100n, shippingCost: 900n, cost: 2500n })).toBe(4000n);
  });

  it("gives each item a status", () => {
    const today = new Date("2026-12-17T10:00:00Z");
    const base = { isActive: true, qtyOnHand: 1000n, reservedUntil: null };
    expect(itemStatus(base, { listings: 0, sales: 0 }, today)).toBe("IN_STOCK");
    expect(itemStatus(base, { listings: 2, sales: 0 }, today)).toBe("LISTED");
    expect(itemStatus({ ...base, reservedUntil: new Date("2026-12-20") }, { listings: 2, sales: 0 }, today)).toBe("RESERVED");
    expect(itemStatus({ ...base, reservedUntil: new Date("2026-12-01") }, { listings: 2, sales: 0 }, today)).toBe("LISTED");
    expect(itemStatus({ ...base, qtyOnHand: 0n }, { listings: 1, sales: 1 }, today)).toBe("SOLD");
    expect(itemStatus({ ...base, qtyOnHand: 0n }, { listings: 0, sales: 0 }, today)).toBe("OUT");
    expect(itemStatus({ ...base, isActive: false }, { listings: 0, sales: 0 }, today)).toBe("ARCHIVED");
  });

  it("names date ranges and compares periods", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const m = periodOf("month", now);
    expect(m.from.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(m.to.toISOString()).toBe("2026-12-17T23:59:59.999Z");
    expect(periodOf("week", now).from.toISOString()).toBe("2026-12-14T00:00:00.000Z"); // Monday
    expect(periodOf("quarter", now).from.toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(previousPeriod(m).to.toISOString()).toBe("2026-11-30T23:59:59.999Z");
    expect(change(11800n, 10000n)).toBe(18);
    expect(change(5n, 0n)).toBeNull();
  });
});

describe("channels, items and sales", () => {
  let ebay: string, fb: string, shoes: string, ps5: string;

  it("adds channels the company defines, with fees and an 'owed by' account", async () => {
    ebay = (await saveChannel(companyId, actor, { name: "eBay", color: "#E53238", feeBasisPoints: 1325, feeFixed: 30n, deposit: "owed" })).id;
    fb = (await saveChannel(companyId, actor, { name: "Facebook", deposit: bankId })).id;
    await expect(saveChannel(companyId, actor, { name: "ebay" })).rejects.toThrow(/already a channel/);
    const owed = await db.account.findFirstOrThrow({ where: { companyId, name: "Owed by eBay" } });
    expect(owed).toMatchObject({ type: "ASSET", detailType: "Other current asset" });
    const temp = await saveChannel(companyId, actor, { name: "Etsy" });
    await deleteChannel(companyId, actor, temp.id);
    expect(await db.salesChannel.count({ where: { companyId } })).toBe(2);
  });

  it("adds items with seller details, opening stock and listings", async () => {
    shoes = (await createSellerItem(companyId, actor, {
      name: "Nike Air Max 90 Red", nicknames: "red nike 10, am90", sku: "NK-AM90-10", category: "Shoes", brand: "Nike", condition: "USED",
      retailPrice: 13000n, salesPrice: 7500n, minPrice: 6000n, location: "Garage – Shelf B3", purchaseDate: new Date("2026-11-02"),
    }, { quantity: 1000n, unitCost: 2500n, source: bankId, date: new Date("2026-11-02") }, [ebay, fb])).id;
    ps5 = (await createSellerItem(companyId, actor, { name: "PS5 Slim", salesPrice: 39900n, location: "Office – Bin 4" },
      { quantity: 2000n, unitCost: 31000n, source: "opening", date: new Date("2026-12-01") }, [])).id;
    const s = await db.item.findUniqueOrThrow({ where: { id: shoes }, include: { listings: true } });
    expect(s).toMatchObject({ type: "INVENTORY", qtyOnHand: 1000n, stockValue: 2500n, purchaseCost: 2500n, condition: "USED" });
    expect(s.listings).toHaveLength(2);
    expect(await balanceOf("Inventory")).toBe(2500n + 62000n);
    expect(await balanceOf("Opening balance equity")).toBe(62000n);
    await expect(createSellerItem(companyId, actor, { name: "x", minPrice: 500n, salesPrice: 400n }, null)).rejects.toThrow(/lowest price/);
    await balanced();
  });

  it("finds items by nickname, location and SKU", async () => {
    const find = (q: string) => db.item.findMany({ where: { companyId, ...searchWhere(q) }, select: { name: true } }).then((r) => r.map((x) => x.name));
    expect(await find("am90")).toEqual(["Nike Air Max 90 Red"]);
    expect(await find("red nike")).toEqual(["Nike Air Max 90 Red"]);
    expect(await find("bin 4")).toEqual(["PS5 Slim"]);
    expect(await find("nk-am90")).toEqual(["Nike Air Max 90 Red"]);
  });

  it("marks an item sold with fees and shipping, posting one balanced entry", async () => {
    const r = await markSold(companyId, actor, {
      itemId: shoes, channelId: ebay, soldAt: new Date("2026-12-10T15:30:00Z"), quantity: 1000n, price: 5500n,
      shippingCharged: 1000n, fees: null, shippingCost: 900n, buyer: "J. Smith", orderNumber: "12-3456",
    });
    // fee = 13.25% of (55 + 10) + 0.30 = 8.61 + 0.30 = 8.91
    expect(r.sale.fees).toBe(891n);
    expect(r.profit).toBe(5500n + 1000n - 891n - 900n - 2500n);
    expect(r.belowMin).toBe(true); // sold under the $60 floor
    const item = await db.item.findUniqueOrThrow({ where: { id: shoes } });
    expect(item.qtyOnHand).toBe(0n);
    expect(await balanceOf("Owed by eBay")).toBe(5500n + 1000n - 891n - 900n);
    expect(await balanceOf("Selling fees")).toBe(891n);
    expect(await balanceOf("Shipping income")).toBe(1000n);
    expect(await balanceOf("Shipping and delivery")).toBe(900n);
    await expect(markSold(companyId, actor, { itemId: shoes, channelId: ebay, soldAt: new Date(), quantity: 1000n, price: 100n })).rejects.toThrow(/Only 0/);
    await balanced();
  });

  it("undoes a sale: stock back, entry reversed", async () => {
    const sale = await db.channelSale.findFirstOrThrow({ where: { itemId: shoes } });
    await undoSale(companyId, actor, sale.id);
    expect((await db.item.findUniqueOrThrow({ where: { id: shoes } })).qtyOnHand).toBe(1000n);
    expect(await balanceOf("Owed by eBay")).toBe(0n);
    expect(await balanceOf("Selling fees")).toBe(0n);
    await expect(undoSale(companyId, actor, sale.id)).rejects.toThrow(/already undone/);
    await balanced();
  });

  it("sells part of a quantity on another channel and reports per channel", async () => {
    await markSold(companyId, actor, { itemId: ps5, channelId: fb, soldAt: new Date("2026-12-12T12:00:00Z"), quantity: 1000n, price: 38000n });
    await markSold(companyId, actor, { itemId: shoes, channelId: ebay, soldAt: new Date("2026-12-14T12:00:00Z"), quantity: 1000n, price: 7500n, fees: 1000n });
    const ps = await db.item.findUniqueOrThrow({ where: { id: ps5 } });
    expect(ps).toMatchObject({ qtyOnHand: 1000n, stockValue: 31000n });
    const p = { from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-31T23:59:59Z") };
    const rows = await profitByChannel(companyId, p);
    expect(rows.map((r) => [r.name, r.sales, r.profit])).toEqual([["Facebook", 38000n, 7000n], ["eBay", 7500n, 4000n]]);
    const { cards, best } = await channelCards(companyId, p, new Date("2026-12-17T12:00:00Z"));
    expect(cards.map((c) => c.name)).toEqual(["eBay", "Facebook"]);
    expect(cards[0]).toMatchObject({ sales: 7500n, profit: 4000n, fees: 1000n, listedNow: 0 });
    expect(cards[0].trend.reduce((a, b) => a + b, 0n)).toBe(7500n);
    expect(best?.name).toBe("Facebook");
    const sum = await inventorySummary(companyId, new Date("2026-12-17T12:00:00Z"));
    expect(sum).toMatchObject({ products: 1, units: 1000n, atCost: 31000n, atAsk: 39900n });
    await balanced();
  });

  it("writes off, archives, bulk-updates and deletes only what's safe", async () => {
    const lamp = await createSellerItem(companyId, actor, { name: "Brass lamp" }, { quantity: 3000n, unitCost: 1000n, source: bankId, date: new Date("2026-12-05") });
    await addStock(companyId, actor, lamp.id, { quantity: 1000n, unitCost: 1400n, source: bankId, date: new Date("2026-12-06") });
    const w = await writeOff(companyId, actor, lamp.id, "Damaged", 1000n);
    expect(w.value).toBe(1100n); // average cost of 4 lamps worth $44
    expect(await balanceOf("Inventory adjustments")).toBe(1100n);

    await setListings(companyId, actor, lamp.id, [fb]);
    expect(await bulkUpdate(companyId, actor, [lamp.id, ps5], { kind: "list", channelId: ebay })).toBe(2);
    await bulkUpdate(companyId, actor, [lamp.id, ps5], { kind: "location", location: "Shelf C1" });
    await bulkUpdate(companyId, actor, [lamp.id], { kind: "price", price: 2500n });
    const l = await db.item.findUniqueOrThrow({ where: { id: lamp.id }, include: { listings: true } });
    expect(l).toMatchObject({ location: "Shelf C1", salesPrice: 2500n });
    expect(l.listings).toHaveLength(2);
    await bulkUpdate(companyId, actor, [lamp.id], { kind: "archive" });
    expect((await db.item.findUniqueOrThrow({ where: { id: lamp.id } })).isActive).toBe(false);

    await expect(deleteItem(companyId, actor, ps5)).rejects.toThrow(/can't be deleted/);
    const before = await balanceOf("Inventory");
    await deleteItem(companyId, actor, lamp.id);
    expect(await db.item.findUnique({ where: { id: lamp.id } })).toBeNull();
    expect(await balanceOf("Inventory")).toBe(before - 3300n); // its remaining stock entries reversed
    await expect(deleteChannel(companyId, actor, ebay)).rejects.toThrow(/has sales/);
    await balanced();
  });
});

describe("inventory CSV", () => {
  const csv = [
    "Item name,Nickname,SKU,Condition,Qty,Unit cost,MSRP,Asking price,Shelf,Date bought,Channels",
    "Vintage camera,old canon,CAM-1,Used,1,40,250,120,Shelf A1,2026-10-05,eBay; Mercari",
    "Board game,catan,BG-1,new,3,12.50,45,30,Shelf A2,10/20/2026,Facebook",
    ",no name,,,,,,,,,",
    "Bad price,,BP-1,,1,abc,,,,,",
    "Old phone,,,Mint,1,10,,,,,",
  ].join("\n");

  it("matches columns by heading and checks every row first", async () => {
    expect(parseDateCell("2026-02-30")).toBeUndefined();
    expect(parseDateCell("")).toBeNull();
    const map = guessInventoryColumns(csv.split("\n")[0].split(","));
    expect(map).toMatchObject({ name: 0, nicknames: 1, sku: 2, condition: 3, quantity: 4, cost: 5, retailPrice: 6, salesPrice: 7, location: 8, purchaseDate: 9, channels: 10 });
    const { rows } = await previewInventoryImport(companyId, csv);
    expect(rows.map((r) => r.error ?? "ok")).toEqual(["ok", "ok", "No name.", "Cost isn't a number.", "ok"]);
    expect(rows[1].parsed).toMatchObject({ quantity: 3000n, cost: 1250n, salesPrice: 3000n, condition: "NEW" });
    expect(rows[4].parsed?.condition).toBe("LIKE_NEW");
  });

  it("imports stock, creates missing channels only when asked, and exports the same columns", async () => {
    await expect(runInventoryImport(companyId, actor, csv, undefined, { existing: "skip", source: "opening", createChannels: false })).rejects.toThrow(/Mercari/);
    const r = await runInventoryImport(companyId, actor, csv, undefined, { existing: "skip", source: "opening", createChannels: true });
    expect(r).toMatchObject({ created: 3, updated: 0, skipped: 2, newChannels: ["Mercari"] });
    const game = await db.item.findFirstOrThrow({ where: { companyId, sku: "BG-1" }, include: { listings: { include: { channel: true } } } });
    expect(game).toMatchObject({ qtyOnHand: 3000n, stockValue: 3750n, location: "Shelf A2", nicknames: "catan" });
    expect(game.listings.map((l) => l.channel.name)).toEqual(["Facebook"]);
    await balanced();

    const out = await exportInventoryCsv(companyId);
    expect(out.split("\r\n")[0]).toContain("Name,Nicknames,SKU");
    expect(out).toContain('Vintage camera,old canon,CAM-1,,,,Used,1,40.00,250.00,120.00,,Shelf A1,,2026-10-05,eBay; Mercari,');

    // Re-import with a changed price and "update": details change, stock doesn't.
    const again = "Name,SKU,Sale price,Quantity\nBoard game,BG-1,28,99\n";
    const u = await runInventoryImport(companyId, actor, again, undefined, { existing: "update", source: "opening", createChannels: false });
    expect(u).toMatchObject({ created: 0, updated: 1 });
    expect(await db.item.findFirstOrThrow({ where: { companyId, sku: "BG-1" } })).toMatchObject({ salesPrice: 2800n, qtyOnHand: 3000n, location: "Shelf A2" });
  });
});
