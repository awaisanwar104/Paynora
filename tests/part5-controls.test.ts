import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, postJournalEntry, trialBalance } from "@/lib/ledger/service";
import { createInvoice, saveCustomer, saveItem, saveVendor } from "@/lib/documents/service";
import { advance, runDue, saveRecurring } from "@/lib/recurring/service";
import { budgetVsActual, saveBudget, saveTag } from "@/lib/tracking/service";
import { latestRates, saveExchangeRate } from "@/lib/currencies/service";
import { adjustStock, lowStock, voidAdjustment } from "@/lib/inventory/service";
import { depreciationThrough, disposeAsset, monthsElapsed, runDepreciation, saveAsset, undoDepreciation, undoDisposal } from "@/lib/assets/service";
import {
  base32Decode, base32Encode, checkSecondFactor, createChallenge, enableTwoFactor, newSecret, openSecret, readChallenge, sealSecret, stepAt, totp, verifyTotp,
} from "@/lib/two-factor";
import { previewImport, runImport } from "@/lib/imports/lists";
import { logTrip, saveMileageSettings } from "@/lib/mileage/service";
import { parseFxRate } from "@/lib/fx";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};
const ids: Record<string, string> = {};
const bal = async (code: string, range?: { from?: Date; to?: Date }) => (await accountBalances(companyId, range)).find((a) => a.id === acct[code])!.balance;
const balanced = async () => expect((await trialBalance(companyId)).balanced).toBe(true);

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "c5@paynora.test", name: "Cam", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "Controls Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" })).id;
  for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
  ids.customer = (await saveCustomer(companyId, actor, { displayName: "Acme" })).id;
  ids.vendor = (await saveVendor(companyId, actor, { displayName: "Landlord" })).id;
});
afterAll(async () => db.$disconnect());

describe("recurring templates", () => {
  it("keeps the day of the month where it can", () => {
    const d = (s: string) => new Date(s);
    expect(advance(d("2026-01-31"), 1, "MONTH", 31).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(advance(d("2026-02-28"), 1, "MONTH", 31).toISOString().slice(0, 10)).toBe("2026-03-31");
    expect(advance(d("2026-03-05"), 2, "WEEK", 5).toISOString().slice(0, 10)).toBe("2026-03-19");
    expect(advance(d("2024-02-29"), 1, "YEAR", 29).toISOString().slice(0, 10)).toBe("2025-02-28");
  });

  it("catches up on missed occurrences, stops at the count, and never repeats one", async () => {
    const t = await saveRecurring(companyId, actor, {
      name: "Monthly retainer", kind: "INVOICE", every: 1, unit: "MONTH", nextDate: new Date("2026-08-31"), remaining: 3,
      payload: { customerId: ids.customer, termsDays: 14, lines: [{ accountId: acct["4100"], description: "Retainer", quantity: "1000", unitPrice: "50000" }] },
    });
    expect(await runDue(new Date("2026-10-15"), companyId)).toEqual({ created: 2, failed: [] });
    const made = await db.invoice.findMany({ where: { recurringId: t.id }, orderBy: { date: "asc" } });
    expect(made.map((i) => i.date.toISOString().slice(0, 10))).toEqual(["2026-08-31", "2026-09-30"]);
    expect(made[0].dueDate?.toISOString().slice(0, 10)).toBe("2026-09-14");
    expect(await runDue(new Date("2026-10-15"), companyId)).toEqual({ created: 0, failed: [] }); // running again adds nothing
    await runDue(new Date("2027-06-01"), companyId);
    const after = await db.recurringTemplate.findUniqueOrThrow({ where: { id: t.id } });
    expect(after).toMatchObject({ remaining: 0, runCount: 3, isActive: false });
    expect(await db.invoice.count({ where: { recurringId: t.id } })).toBe(3);
  });

  it("posts recurring journal entries and bills", async () => {
    await saveRecurring(companyId, actor, {
      name: "Rent", kind: "BILL", every: 1, unit: "MONTH", nextDate: new Date("2026-11-01"),
      payload: { vendorId: ids.vendor, lines: [{ accountId: acct["6500"], amount: "200000" }] },
    });
    await saveRecurring(companyId, actor, {
      name: "Prepaid insurance", kind: "JOURNAL", every: 1, unit: "MONTH", nextDate: new Date("2026-11-30"), endDate: new Date("2026-12-31"),
      payload: { lines: [{ accountId: acct["6200"], debit: "10000", credit: "0" }, { accountId: acct["1300"], debit: "0", credit: "10000" }] },
    });
    expect((await runDue(new Date("2026-12-31"), companyId)).created).toBe(4);
    expect(await bal("6500")).toBe(400000n);
    expect(await bal("6200")).toBe(20000n);
    expect((await db.recurringTemplate.findFirstOrThrow({ where: { name: "Prepaid insurance" } })).isActive).toBe(false); // past its end date
    await balanced();
  });

  it("pauses a template that fails, with the reason", async () => {
    const t = await saveRecurring(companyId, actor, {
      name: "Broken", kind: "JOURNAL", every: 1, unit: "WEEK", nextDate: new Date("2026-12-01"),
      payload: { lines: [{ accountId: acct["6200"], debit: "100", credit: "0" }, { accountId: acct["1300"], debit: "0", credit: "100" }] },
    });
    await db.account.update({ where: { id: acct["1300"] }, data: { isActive: false } });
    const r = await runDue(new Date("2026-12-02"), companyId);
    await db.account.update({ where: { id: acct["1300"] }, data: { isActive: true } });
    expect(r.failed.map((f) => f.name)).toEqual(["Broken"]);
    const after = await db.recurringTemplate.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.isActive).toBe(false);
    expect(after.lastError).toMatch(/Paused on 2026-12-01/);
  });
});

describe("classes, locations and budgets", () => {
  it("tags lines and reports by class, with untagged as 'none'", async () => {
    ids.east = (await saveTag(companyId, actor, "class", { name: "East" })).id;
    ids.shop = (await saveTag(companyId, actor, "location", { name: "Main shop" })).id;
    await expect(saveTag(companyId, actor, "class", { name: "East" })).rejects.toThrow(/already/);
    await createInvoice(companyId, actor, {
      customerId: ids.customer, date: new Date("2027-01-10"), classId: ids.east, locationId: ids.shop,
      lines: [{ accountId: acct["4100"], description: "East job", quantity: 1000n, unitPrice: 30000n }],
    });
    await postJournalEntry(companyId, actor, {
      date: new Date("2027-01-12"), lines: [
        { accountId: acct["6700"], debit: 5000n, credit: 0n, classId: ids.east },
        { accountId: acct["1010"], debit: 0n, credit: 5000n },
      ],
    });
    const jan = { from: new Date("2027-01-01"), to: new Date("2027-01-31") };
    const east = await accountBalances(companyId, jan, { classId: ids.east });
    expect(east.find((a) => a.id === acct["4100"])!.balance).toBe(30000n);
    expect(east.find((a) => a.id === acct["6700"])!.balance).toBe(5000n);
    const none = await accountBalances(companyId, jan, { classId: "none" });
    expect(none.find((a) => a.id === acct["4100"])!.balance).toBe(0n);
    expect(none.find((a) => a.id === acct["1010"])!.balance).toBe(-5000n);
    const shop = await accountBalances(companyId, jan, { locationId: ids.shop });
    expect(shop.find((a) => a.id === acct["4100"])!.balance).toBe(30000n);
  });

  it("refuses inactive tags", async () => {
    const old = await saveTag(companyId, actor, "class", { name: "Old", isActive: false });
    await expect(postJournalEntry(companyId, actor, {
      date: new Date("2027-01-12"), lines: [{ accountId: acct["6700"], debit: 1n, credit: 0n, classId: old.id }, { accountId: acct["1010"], debit: 0n, credit: 1n }],
    })).rejects.toThrow(/class/i);
  });

  it("compares a class budget with what happened", async () => {
    const months = (v: bigint) => Array.from({ length: 12 }, () => v);
    const budgetId = await saveBudget(companyId, actor, { name: "East 2027", fiscalYear: 2027, classId: ids.east, amounts: { [acct["4100"]]: months(25000n), [acct["6700"]]: months(0n) } });
    await expect(saveBudget(companyId, actor, { name: "Bad", fiscalYear: 2027, amounts: { [acct["1010"]]: months(1n) } })).rejects.toThrow(/income and expense/i);
    const r = (await budgetVsActual(companyId, budgetId, 1))!;
    expect(r.months[0].label).toBe("Jan 27");
    const sales = r.rows.find((x) => x.account.id === acct["4100"])!;
    expect(sales.budgeted[0]).toBe(25000n);
    expect(sales.actual[0]).toBe(30000n);
    expect(sales.actual[1]).toBe(0n);
    const travel = r.rows.find((x) => x.account.id === acct["6700"])!; // only zeros were budgeted, but it shows because it was spent
    expect(travel.actual[0]).toBe(5000n);
  });
});

describe("exchange rates", () => {
  it("keeps one rate per day and finds the latest", async () => {
    await saveExchangeRate(companyId, actor, { currency: "EUR", date: new Date("2027-01-01"), rate: parseFxRate("1.08") });
    await saveExchangeRate(companyId, actor, { currency: "EUR", date: new Date("2027-01-05"), rate: parseFxRate("1.10") });
    await saveExchangeRate(companyId, actor, { currency: "EUR", date: new Date("2027-01-05"), rate: parseFxRate("1.11") }); // replaces
    await expect(saveExchangeRate(companyId, actor, { currency: "USD", date: new Date("2027-01-05"), rate: 1n })).rejects.toThrow(/your own currency/);
    expect(await db.exchangeRate.count({ where: { companyId } })).toBe(2);
    const rates = await latestRates(companyId, new Date("2027-01-03"));
    expect(rates.EUR).toEqual({ rate: "1.08", date: "2027-01-01" });
  });
});

describe("stock adjustments", () => {
  it("counts stock in and out at cost, and flags low stock", async () => {
    ids.bolt = (await saveItem(companyId, actor, {
      name: "Bolt", type: "INVENTORY", salesPrice: 100n, incomeAccountId: acct["4000"], expenseAccountId: acct["5000"], assetAccountId: acct["1200"], reorderPoint: 5000n, taxable: false,
    })).id;
    await expect(adjustStock(companyId, actor, { itemId: ids.bolt, date: new Date("2027-01-02"), quantityDelta: 10000n })).rejects.toThrow(/value/i);
    await adjustStock(companyId, actor, { itemId: ids.bolt, date: new Date("2027-01-02"), quantityDelta: 10000n, value: 2000n, offsetAccountId: acct["3999"] });
    expect(await bal("1200")).toBe(2000n);
    const shrink = await adjustStock(companyId, actor, { itemId: ids.bolt, date: new Date("2027-01-20"), quantityDelta: -6000n, memo: "Count" });
    expect(await db.item.findUniqueOrThrow({ where: { id: ids.bolt } })).toMatchObject({ qtyOnHand: 4000n, stockValue: 800n });
    expect(await bal("1200")).toBe(800n);
    expect((await lowStock(companyId)).map((i) => i.name)).toEqual(["Bolt"]);
    await voidAdjustment(companyId, actor, shrink.id);
    expect(await db.item.findUniqueOrThrow({ where: { id: ids.bolt } })).toMatchObject({ qtyOnHand: 10000n, stockValue: 2000n });
    expect(await lowStock(companyId)).toEqual([]);
    await balanced();
  });
});

describe("fixed assets", () => {
  it("works out straight-line amounts", () => {
    expect(monthsElapsed(new Date("2027-01-15"), new Date("2027-03-31"))).toBe(3);
    expect(depreciationThrough({ cost: 1000n, salvage: 100n, lifeMonths: 36 }, 1)).toBe(25n);
    expect(depreciationThrough({ cost: 1000n, salvage: 100n, lifeMonths: 36 }, 40)).toBe(900n);
  });

  it("depreciates monthly, undoes the latest run, and books a gain or loss on sale", async () => {
    const a = await saveAsset(companyId, actor, { name: "Van", assetAccountId: acct["1500"], purchaseDate: new Date("2027-01-10"), cost: 3_600_000n, salvage: 0n, lifeMonths: 36 });
    expect(a.accumAccountId).toBe(acct["1510"]);
    const run = await runDepreciation(companyId, actor, new Date("2027-03-15"));
    expect(run.total).toBe(300_000n);
    expect(run.throughDate.toISOString().slice(0, 10)).toBe("2027-03-31");
    await expect(runDepreciation(companyId, actor, new Date("2027-02-28"))).rejects.toThrow(/already been posted/);
    await undoDepreciation(companyId, actor, run.id);
    expect((await db.fixedAsset.findUniqueOrThrow({ where: { id: a.id } })).depreciated).toBe(0n);
    await runDepreciation(companyId, actor, new Date("2027-06-30"));
    expect((await db.fixedAsset.findUniqueOrThrow({ where: { id: a.id } })).depreciated).toBe(600_000n);
    expect(await bal("1510")).toBe(-600_000n);

    await disposeAsset(companyId, actor, a.id, { date: new Date("2027-07-01"), proceeds: 3_200_000n, depositAccountId: acct["1010"] }); // book 3,000,000 → gain 200,000
    const gain = await db.account.findFirstOrThrow({ where: { companyId, code: "4950" } });
    expect((await accountBalances(companyId)).find((x) => x.id === gain.id)!.balance).toBe(200_000n);
    expect(await bal("1510")).toBe(0n);
    await expect(runDepreciation(companyId, actor, new Date("2027-08-31"))).rejects.toThrow(/no depreciation/);
    await undoDisposal(companyId, actor, a.id);
    expect((await accountBalances(companyId)).find((x) => x.id === gain.id)!.balance).toBe(0n);
    await balanced();
  });
});

describe("two-step login", () => {
  it("matches the RFC 6238 test vector", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(base32Decode(secret).toString()).toBe("12345678901234567890");
    expect(totp(secret, stepAt(59_000))).toBe("287082");
    expect(totp(secret, stepAt(1_111_111_109_000))).toBe("081804");
    expect(verifyTotp(secret, "081804", 1_111_111_109_000 + 30_000)).toBe(true); // one step late is fine
    expect(verifyTotp(secret, "081804", 1_111_111_109_000 + 120_000)).toBe(false);
  });

  it("seals secrets and checks codes and one-time recovery codes", async () => {
    const s = newSecret();
    expect(openSecret(sealSecret(s))).toBe(s);
    expect(await enableTwoFactor(actor.userId, s, "000000" === totp(s, stepAt(Date.now())) ? "111111" : "000000")).toBeNull();
    const codes = (await enableTwoFactor(actor.userId, s, totp(s, stepAt(Date.now()))))!;
    expect(codes).toHaveLength(10);
    // The code used to turn it on can't be used again to log in; the next step's code can.
    expect(await checkSecondFactor(actor.userId, totp(s, stepAt(Date.now())))).toBeNull();
    expect(await checkSecondFactor(actor.userId, totp(s, stepAt(Date.now()) + 1))).toBe("totp");
    expect(await checkSecondFactor(actor.userId, totp(s, stepAt(Date.now()) + 1))).toBeNull(); // replayed
    expect(await checkSecondFactor(actor.userId, codes[0])).toBe("recovery");
    expect(await checkSecondFactor(actor.userId, codes[0])).toBeNull(); // used up
    expect(await checkSecondFactor(actor.userId, "12345")).toBeNull();
  });

  it("limits attempts on a login challenge", async () => {
    const token = await createChallenge(actor.userId);
    for (let i = 0; i < 5; i++) expect(await readChallenge(token)).not.toBeNull();
    expect(await readChallenge(token)).toBeNull();
    expect(await readChallenge("nonsense")).toBeNull();
  });
});

describe("CSV list import", () => {
  const csv = "Customer Name,E-mail,Terms,Currency\nAcme,dup@x.test,30,\nBeta Ltd,beta@x.test,net 15,eur\n,nobody@x.test,,\n\"Gamma, Inc\",g@x.test,,USD\n";

  it("matches columns, flags duplicates and errors, and imports the rest", async () => {
    const p = await previewImport(companyId, "customers", csv);
    expect(p.columns.displayName).toBe(0);
    expect(p.columns.email).toBe(1);
    expect(p.rows.map((r) => [r.values.displayName, !!r.duplicate, !!r.error])).toEqual([["Acme", true, false], ["Beta Ltd", false, false], ["", false, true], ["Gamma, Inc", false, false]]);
    expect(await runImport(companyId, actor, "customers", csv)).toEqual({ imported: 2, skipped: 2 });
    const beta = await db.customer.findFirstOrThrow({ where: { companyId, displayName: "Beta Ltd" } });
    expect(beta).toMatchObject({ terms: 15, currency: "EUR" });
    expect((await db.customer.findFirstOrThrow({ where: { companyId, displayName: "Gamma, Inc" } })).currency).toBeNull();
    await expect(runImport(companyId, actor, "customers", csv)).rejects.toThrow(/nothing new/);
  });

  it("imports products as services or non-stock products", async () => {
    const r = await runImport(companyId, actor, "products", "Item,Type,Price\nConsulting hour,Service,$120.00\nCable,Non-inventory,4.50\n");
    expect(r.imported).toBe(2);
    expect(await db.item.findFirstOrThrow({ where: { companyId, name: "Cable" } })).toMatchObject({ type: "NON_INVENTORY", salesPrice: 450n });
    expect(await db.item.findFirstOrThrow({ where: { companyId, name: "Consulting hour" } })).toMatchObject({ type: "SERVICE", salesPrice: 12000n });
  });
});

describe("mileage", () => {
  it("values business trips at the company rate", async () => {
    await saveMileageSettings(companyId, actor, { rate: 70n, unit: "mi" });
    const t = await logTrip(companyId, actor, { date: new Date("2027-01-05"), driver: "Cam", purpose: "Site visit", distance: 42500n, business: true });
    expect(t).toMatchObject({ rate: 70n, amount: 2975n, unit: "mi" });
    const p = await logTrip(companyId, actor, { date: new Date("2027-01-06"), driver: "Cam", purpose: "School run", distance: 5000n, business: false });
    expect(p.amount).toBe(0n);
    await expect(logTrip(companyId, actor, { date: new Date("2027-01-06"), driver: "Cam", purpose: "x", distance: 0n, business: true })).rejects.toThrow(/distance/);
  });
});
