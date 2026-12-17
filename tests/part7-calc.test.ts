// Every way a sale's numbers can go wrong: quantities, prices, fees, shipping, rounding, the last
// unit's cost, losses, undo twice, archived items. The books must balance after every case.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, trialBalance } from "@/lib/ledger/service";
import { addStock, channelFee, createSellerItem, markSold, parsePercent, saleTotal, saveChannel, setArchived, undoSale, writeOff } from "@/lib/inventory/selling";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
let ebay: string, local: string;
const balanced = async () => expect((await trialBalance(companyId)).balanced).toBe(true);
const balanceOf = async (name: string) => (await accountBalances(companyId)).find((b) => b.name === name)?.balance ?? 0n;
const now = new Date();
const item = async (name: string, qty: bigint, unitCost: bigint, extra: Record<string, unknown> = {}) =>
  createSellerItem(companyId, actor, { name, salesPrice: 2700n, ...extra }, { quantity: qty, unitCost, source: "opening", date: now }, []);
const sell = (itemId: string, o: Partial<Parameters<typeof markSold>[2]>) =>
  markSold(companyId, actor, { itemId, channelId: local, soldAt: now, quantity: 1000n, price: 2700n, ...o });

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "calc@paynora.test", name: "Sam", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "Calc Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Retail" })).id;
  ebay = (await saveChannel(companyId, actor, { name: "eBay", feeBasisPoints: 1325, feeFixed: 30n, deposit: "owed" })).id;
  local = (await saveChannel(companyId, actor, { name: "Local" })).id;
});
afterAll(async () => db.$disconnect());

describe("sale totals and fees (no database)", () => {
  it("multiplies price each by quantity, rounding half up to the cent", () => {
    expect(saleTotal(2700n, 1000n)).toBe(2700n); // 1 × 27.00
    expect(saleTotal(2700n, 2000n)).toBe(5400n); // 2 × 27.00 = 54.00 (the reported bug)
    expect(saleTotal(2710n, 3000n)).toBe(8130n); // 3 × 27.10, no float drift
    expect(saleTotal(999n, 1500n)).toBe(1499n); // 1.5 × 9.99 = 14.985 → 14.99 (half up)
    expect(saleTotal(1n, 500n)).toBe(1n); // half a cent rounds up
    expect(saleTotal(1n, 499n)).toBe(0n);
    expect(saleTotal(0n, 2000n)).toBe(0n); // given away
    expect(saleTotal(-100n, 1000n)).toBe(0n);
    expect(saleTotal(2700n, 0n)).toBe(0n);
  });

  it("charges the fee on price plus shipping, never on nothing", () => {
    const ch = { feeBasisPoints: 1325, feeFixed: 30n };
    expect(channelFee(ch, 9000n)).toBe(1223n); // 13.25% of 90.00 = 11.925 → 11.93, + 0.30
    expect(channelFee(ch, 0n)).toBe(0n); // free item, no shipping: no fixed fee either
    expect(channelFee(ch, -500n)).toBe(0n);
    expect(channelFee({ feeBasisPoints: 0, feeFixed: 0n }, 5000n)).toBe(0n);
    expect(channelFee({ feeBasisPoints: 10000, feeFixed: 0n }, 5000n)).toBe(5000n); // 100%
  });

  it("refuses fee percentages that aren't 0–100 with up to 2 decimals", () => {
    for (const bad of ["-1", "100.01", "101", "13.255", "abc", "1e2"]) expect(() => parsePercent(bad)).toThrow();
    expect(parsePercent("")).toBe(0);
    expect(parsePercent("100")).toBe(10000);
    expect(parsePercent("0.5")).toBe(50);
  });
});

describe("selling: refused inputs leave stock and books untouched", () => {
  it("refuses zero, negative and more-than-in-stock quantities", async () => {
    const it1 = await item("Shoes A", 2000n, 2000n);
    await expect(sell(it1.id, { quantity: 0n })).rejects.toThrow("how many");
    await expect(sell(it1.id, { quantity: -1000n })).rejects.toThrow("how many");
    await expect(sell(it1.id, { quantity: 3000n })).rejects.toThrow("Only 2 of Shoes A in stock");
    const after = await db.item.findUniqueOrThrow({ where: { id: it1.id } });
    expect(after.qtyOnHand).toBe(2000n);
    expect(after.stockValue).toBe(4000n);
    expect(await db.channelSale.count({ where: { itemId: it1.id } })).toBe(0);
    await balanced();
  });

  it("refuses negative prices, fees and shipping", async () => {
    const it1 = await item("Shoes B", 1000n, 2000n);
    await expect(sell(it1.id, { price: -1n })).rejects.toThrow("negative");
    await expect(sell(it1.id, { fees: -1n })).rejects.toThrow("negative");
    await expect(sell(it1.id, { shippingCharged: -1n })).rejects.toThrow("negative");
    await expect(sell(it1.id, { shippingCost: -1n })).rejects.toThrow("negative");
    expect((await db.item.findUniqueOrThrow({ where: { id: it1.id } })).qtyOnHand).toBe(1000n);
  });

  it("refuses a sale dated in the future, on another company's channel, or of an archived item", async () => {
    const it1 = await item("Shoes C", 1000n, 2000n);
    await expect(sell(it1.id, { soldAt: new Date(Date.now() + 3 * 86_400_000) })).rejects.toThrow("future");
    await expect(sell(it1.id, { channelId: "nope" })).rejects.toThrow("Choose where it sold");
    await setArchived(companyId, actor, [it1.id], true);
    await expect(sell(it1.id, {})).rejects.toThrow("archived");
    await setArchived(companyId, actor, [it1.id], false);
  });

  it("refuses with nothing at all to record", async () => {
    const free = await createSellerItem(companyId, actor, { name: "Free sticker" }, { quantity: 1000n, unitCost: 0n, source: "opening", date: now }, []);
    await expect(sell(free.id, { price: 0n })).rejects.toThrow("no amounts");
    expect((await db.item.findUniqueOrThrow({ where: { id: free.id } })).qtyOnHand).toBe(1000n);
  });
});

describe("selling: the numbers that are recorded", () => {
  it("2 × 27.00 records 54.00, the cost of 2 and the right profit", async () => {
    const it1 = await item("Shoes D", 2000n, 2000n); // 2 at 20.00
    const r = await sell(it1.id, { quantity: 2000n, price: saleTotal(2700n, 2000n) });
    expect(r.sale.price).toBe(5400n);
    expect(r.sale.cost).toBe(4000n);
    expect(r.profit).toBe(1400n);
    const after = await db.item.findUniqueOrThrow({ where: { id: it1.id } });
    expect(after.qtyOnHand).toBe(0n);
    expect(after.stockValue).toBe(0n);
    await balanced();
  });

  it("takes average cost for part of the stock and everything that's left for the last unit", async () => {
    const it1 = await item("Mugs", 3000n, 1000n); // 3 at 10.00 = 30.00
    await addStock(companyId, actor, it1.id, { quantity: 1000n, unitCost: 1001n, source: "opening", date: now }); // 4 for 40.01
    const a = await sell(it1.id, { price: 1500n }); // 40.01 / 4 = 10.0025 → 10.00
    const b = await sell(it1.id, { quantity: 2000n, price: 3000n }); // 30.01 × 2/3 = 20.0067 → 20.01
    const c = await sell(it1.id, { price: 1500n }); // last one takes the rest
    expect(a.sale.cost + b.sale.cost + c.sale.cost).toBe(4001n); // nothing lost or invented in rounding
    expect((await db.item.findUniqueOrThrow({ where: { id: it1.id } })).stockValue).toBe(0n);
    await balanced();
  });

  it("handles fractional quantities", async () => {
    const it1 = await item("Fabric (metres)", 10_000n, 500n); // 10 m at 5.00
    const r = await sell(it1.id, { quantity: 2500n, price: saleTotal(800n, 2500n) }); // 2.5 m at 8.00
    expect(r.sale.price).toBe(2000n);
    expect(r.sale.cost).toBe(1250n);
    expect((await db.item.findUniqueOrThrow({ where: { id: it1.id } })).qtyOnHand).toBe(7500n);
  });

  it("uses the channel fee on price + shipping, or a typed fee, or 0 when typed 0", async () => {
    const it1 = await item("Jacket", 3000n, 2500n);
    const auto = await sell(it1.id, { channelId: ebay, price: 8000n, shippingCharged: 1000n, shippingCost: 800n });
    expect(auto.sale.fees).toBe(1223n);
    expect(auto.profit).toBe(8000n + 1000n - 1223n - 800n - 2500n);
    const typed = await sell(it1.id, { channelId: ebay, price: 8000n, fees: 500n });
    expect(typed.sale.fees).toBe(500n);
    const zero = await sell(it1.id, { channelId: ebay, price: 8000n, fees: 0n });
    expect(zero.sale.fees).toBe(0n);
    await balanced();
  });

  it("records a loss when fees and shipping are more than the price", async () => {
    const it1 = await item("Cheap cable", 1000n, 300n);
    const r = await sell(it1.id, { channelId: ebay, price: 100n, shippingCost: 500n, fees: 200n });
    expect(r.profit).toBe(100n - 200n - 500n - 300n); // −9.00
    await balanced(); // the money owed back is a credit to the deposit account, still balanced
  });

  it("warns below the lowest price per unit, not per total", async () => {
    const it1 = await item("Lamp", 2000n, 1000n, { minPrice: 2500n });
    const ok = await sell(it1.id, { quantity: 2000n, price: saleTotal(2600n, 2000n) }); // 26 each, total 52
    expect(ok.belowMin).toBe(false);
    await addStock(companyId, actor, it1.id, { quantity: 2000n, unitCost: 1000n, source: "opening", date: now });
    const low = await sell(it1.id, { quantity: 2000n, price: saleTotal(2400n, 2000n) }); // 24 each, total 48 > 25 but below per unit
    expect(low.belowMin).toBe(true);
  });

  it("undo restores stock and value exactly, and only once", async () => {
    const it1 = await item("Watch", 2000n, 3333n);
    const before = await db.item.findUniqueOrThrow({ where: { id: it1.id } });
    const r = await sell(it1.id, { channelId: ebay, price: 9000n, shippingCharged: 500n, shippingCost: 400n });
    const owedBefore = await balanceOf("Owed by eBay");
    await undoSale(companyId, actor, r.sale.id);
    const after = await db.item.findUniqueOrThrow({ where: { id: it1.id } });
    expect(after.qtyOnHand).toBe(before.qtyOnHand);
    expect(after.stockValue).toBe(before.stockValue);
    expect(await balanceOf("Owed by eBay")).toBe(owedBefore - (9000n + 500n - r.sale.fees - 400n));
    await expect(undoSale(companyId, actor, r.sale.id)).rejects.toThrow("already undone");
    await balanced();
  });

  it("write-offs can't take more than is in stock, or nothing", async () => {
    const it1 = await item("Vase", 1000n, 1500n);
    await expect(writeOff(companyId, actor, it1.id, "Damaged", 2000n)).rejects.toThrow("Only 1");
    await expect(writeOff(companyId, actor, it1.id, "Damaged", 0n)).rejects.toThrow();
    await writeOff(companyId, actor, it1.id, "Damaged");
    await expect(writeOff(companyId, actor, it1.id, "Damaged")).rejects.toThrow("no Vase in stock");
    await balanced();
  });

  it("refuses bad stock additions", async () => {
    const it1 = await item("Plate", 1000n, 500n);
    await expect(addStock(companyId, actor, it1.id, { quantity: 0n, unitCost: 500n, source: "opening", date: now })).rejects.toThrow("how many");
    await expect(addStock(companyId, actor, it1.id, { quantity: 1000n, unitCost: -1n, source: "opening", date: now })).rejects.toThrow("negative");
    await expect(createSellerItem(companyId, actor, { name: "Bad", salesPrice: 1000n, minPrice: 2000n }, null)).rejects.toThrow("above the sale price");
    await expect(createSellerItem(companyId, actor, { name: "Bad2", salesPrice: -1n }, null)).rejects.toThrow("negative");
  });
});
