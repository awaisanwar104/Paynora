import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { accountBalances, createCompany, reverseJournalEntry, trialBalance } from "@/lib/ledger/service";
import { receivePayment, saveCustomer, createInvoice } from "@/lib/documents/service";
import {
  addTransaction, excludeTransaction, finishReconciliation, importStatement, matchCandidates, matchTransaction,
  reconcileState, refreshSuggestions, saveRule, setCategory, undoReconciliation, undoTransaction,
} from "@/lib/banking/service";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};
const bal = async (code: string) => (await accountBalances(companyId)).find((a) => a.id === acct[code])!.balance;
const txn = (description: string) => db.bankTransaction.findFirstOrThrow({ where: { companyId, description } });

const rows = [
  { date: "2026-11-02", description: "GITHUB INC SAN FRANCISCO", amount: -2100n },
  { date: "2026-11-03", description: "POS STARBUCKS #12", amount: -450n },
  { date: "2026-11-05", description: "DEPOSIT ACME LTD", amount: 50000n },
  { date: "2026-11-06", description: "Monthly service charge", amount: -1500n },
  { date: "2026-11-07", description: "Transfer to savings", amount: -10000n },
];

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "b@paynora.test", name: "Bo", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "Bank Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" })).id;
  for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
});
afterAll(async () => db.$disconnect());

describe("importing statements", () => {
  it("imports lines, skips duplicates on a second import, and refuses non-bank accounts", async () => {
    const r = await importStatement(companyId, actor, { accountId: acct["1010"], fileName: "nov.csv", format: "csv", rows });
    expect([r.added, r.duplicates]).toEqual([5, 0]);
    const again = await importStatement(companyId, actor, { accountId: acct["1010"], fileName: "nov-again.csv", format: "csv", rows: [...rows, { date: "2026-11-08", description: "Coffee", amount: -300n }] });
    expect([again.added, again.duplicates]).toEqual([1, 5]);
    await expect(importStatement(companyId, actor, { accountId: acct["6500"], fileName: "x.csv", format: "csv", rows })).rejects.toThrow(/bank, cash or credit card/);
  });

  it("suggests categories from well-known merchants", async () => {
    const gh = await txn("GITHUB INC SAN FRANCISCO");
    expect([gh.suggestionSource, gh.categoryAccountId, gh.payee]).toEqual(["keyword", acct["6600"], "Github San"]);
    const fee = await txn("Monthly service charge");
    expect([fee.suggestionSource, fee.categoryAccountId]).toEqual(["keyword", acct["6100"]]);
  });
});

describe("reviewing lines", () => {
  it("adds a line: money out of the bank, into the category", async () => {
    const gh = await txn("GITHUB INC SAN FRANCISCO");
    const { entry } = await addTransaction(companyId, actor, gh.id, {});
    expect(entry.source).toBe("bank");
    expect(await bal("1010")).toBe(-2100n);
    await expect(addTransaction(companyId, actor, gh.id, {})).rejects.toThrow(/already/);
    await expect(reverseJournalEntry(companyId, actor, entry.id)).rejects.toThrow(/Undo it in Banking/);
  });

  it("refuses receivables as a category, and learns a payee's category from history", async () => {
    const sb = await txn("POS STARBUCKS #12");
    await expect(addTransaction(companyId, actor, sb.id, { categoryAccountId: acct["1100"] })).rejects.toThrow(/invoices and bills/);
    await addTransaction(companyId, actor, sb.id, { categoryAccountId: acct["6700"] });
    await importStatement(companyId, actor, { accountId: acct["1010"], fileName: "dec.csv", format: "csv", rows: [{ date: "2026-12-01", description: "POS DEBIT STARBUCKS #77", amount: -520n }] });
    const next = await txn("POS DEBIT STARBUCKS #77");
    expect([next.suggestionSource, next.categoryAccountId]).toEqual(["history", acct["6700"]]);
  });

  it("matches a deposit to a payment already recorded, instead of counting it twice", async () => {
    const c = await saveCustomer(companyId, actor, { displayName: "Acme Ltd" });
    const inv = await createInvoice(companyId, actor, { customerId: c.id, date: new Date("2026-11-01"), lines: [{ description: "Work", quantity: 1000n, unitPrice: 50000n, accountId: acct["4100"] }] });
    const pay = await receivePayment(companyId, actor, { customerId: c.id, date: new Date("2026-11-04"), amount: 50000n, depositAccountId: acct["1010"], applications: [{ docId: inv.id, amount: 50000n }] });
    const dep = await txn("DEPOSIT ACME LTD");
    const cands = await matchCandidates(companyId, dep.id);
    expect(cands.map((x) => x.entryId)).toEqual([pay.journalEntryId]);
    await matchTransaction(companyId, actor, dep.id, pay.journalEntryId);
    expect(await matchCandidates(companyId, dep.id)).toEqual([]);
    expect(await bal("1010")).toBe(-2100n - 450n + 50000n);
  });

  it("transfers: the other account's line matches the same entry", async () => {
    const tr = await txn("Transfer to savings");
    const { entry } = await addTransaction(companyId, actor, tr.id, { categoryAccountId: acct["1020"] });
    await importStatement(companyId, actor, { accountId: acct["1020"], fileName: "sav.csv", format: "csv", rows: [{ date: "2026-11-07", description: "Transfer from checking", amount: 10000n }] });
    const other = await txn("Transfer from checking");
    expect((await matchCandidates(companyId, other.id)).map((x) => x.entryId)).toEqual([entry.id]);
    await matchTransaction(companyId, actor, other.id, entry.id);
    expect(await bal("1020")).toBe(10000n);
  });

  it("excludes and undoes", async () => {
    const coffee = await txn("Coffee");
    await excludeTransaction(companyId, actor, coffee.id);
    await undoTransaction(companyId, actor, coffee.id);
    expect((await txn("Coffee")).status).toBe("FOR_REVIEW");
    const gh = await txn("GITHUB INC SAN FRANCISCO");
    await undoTransaction(companyId, actor, gh.id);
    expect(await bal("1010")).toBe(-450n + 50000n - 10000n);
    expect((await txn("GITHUB INC SAN FRANCISCO")).status).toBe("FOR_REVIEW");
  });
});

describe("rules", () => {
  it("categorizes and can post automatically; hand-picked categories win", async () => {
    const fee = await txn("Monthly service charge");
    await setCategory(companyId, fee.id, acct["6200"]);
    await saveRule(companyId, actor, { name: "GitHub", direction: "OUT", contains: "github", categoryAccountId: acct["6600"], autoAdd: true });
    await saveRule(companyId, actor, { name: "Fees", direction: "OUT", contains: "service charge", categoryAccountId: acct["6100"], autoAdd: false });
    expect((await txn("Monthly service charge")).categoryAccountId).toBe(acct["6200"]); // picked by hand: left alone
    expect((await txn("GITHUB INC SAN FRANCISCO")).status).toBe("FOR_REVIEW"); // undone by hand: left alone
    const r = await importStatement(companyId, actor, { accountId: acct["1010"], fileName: "dec2.csv", format: "csv", rows: [{ date: "2026-12-02", description: "GITHUB INC", amount: -2100n }] });
    expect(r.autoAdded).toBe(1);
    const auto = await txn("GITHUB INC");
    expect([auto.status, auto.suggestionSource, auto.categoryAccountId]).toEqual(["ADDED", "rule", acct["6600"]]);
  });
});

describe("reconciliation", () => {
  it("only finishes when the ticked lines add up to the statement balance; can be undone", async () => {
    const state = await reconcileState(companyId, acct["1010"], new Date("2026-11-30"));
    expect(state.beginningBalance).toBe(0n);
    const ids = state.lines.map((l) => l.id);
    const total = state.lines.reduce((s, l) => s + l.amount, 0n);
    await expect(finishReconciliation(companyId, actor, { accountId: acct["1010"], statementDate: new Date("2026-11-30"), statementBalance: total + 1n, lineIds: ids })).rejects.toThrow(/Off by \$0.01/);
    const rec = await finishReconciliation(companyId, actor, { accountId: acct["1010"], statementDate: new Date("2026-11-30"), statementBalance: total, lineIds: ids });
    expect((await reconcileState(companyId, acct["1010"], new Date("2026-11-30"))).lines).toEqual([]);
    const tr = await txn("Transfer to savings");
    await expect(undoTransaction(companyId, actor, tr.id)).rejects.toThrow(/reconciliation/);
    await expect(finishReconciliation(companyId, actor, { accountId: acct["1010"], statementDate: new Date("2026-11-15"), statementBalance: 0n, lineIds: [] })).rejects.toThrow(/after the last/);
    await undoReconciliation(companyId, actor, rec.id);
    expect((await reconcileState(companyId, acct["1010"], new Date("2026-11-30"))).lines.length).toBe(ids.length);
  });

  it("keeps the books balanced", async () => {
    await refreshSuggestions(companyId, actor);
    expect((await trialBalance(companyId)).balanced).toBe(true);
    await expect(db.bankTransaction.updateMany({ where: { companyId, status: "FOR_REVIEW" }, data: { status: "ADDED" } })).rejects.toThrow();
  });
});
