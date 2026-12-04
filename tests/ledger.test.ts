import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  accountBalances,
  createCompany,
  postJournalEntry,
  profitAndLoss,
  reverseJournalEntry,
  trialBalance,
  updateAccount,
} from "@/lib/ledger/service";

let companyId: string;
let actor: { userId: string; userName: string };
const acct: Record<string, string> = {};

beforeAll(async () => {
  await db.auditLog.deleteMany();
  await db.journalEntry.deleteMany();
  await db.company.deleteMany();
  await db.user.deleteMany();
  const user = await db.user.create({ data: { email: "t@paynora.test", name: "Tess", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  const c = await createCompany(actor, { name: "Test Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" });
  companyId = c.id;
  for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
});
afterAll(async () => db.$disconnect());

const entry = (date: string, dr: string, cr: string, amt: bigint) => ({
  date: new Date(date),
  lines: [
    { accountId: acct[dr], debit: amt, credit: 0n },
    { accountId: acct[cr], debit: 0n, credit: amt },
  ],
});

describe("ledger service", () => {
  it("creates a company with owner membership, default chart and audit trail", async () => {
    expect(Object.keys(acct).length).toBeGreaterThan(30);
    expect(acct["4110"]).toBeDefined(); // services industry extra
    const m = await db.membership.findFirst({ where: { companyId } });
    expect(m?.role).toBe("OWNER");
    expect(await db.auditLog.count({ where: { companyId, action: "company.create" } })).toBe(1);
  });

  it("posts balanced entries with sequential numbers", async () => {
    const a = await postJournalEntry(companyId, actor, { ...entry("2026-01-05", "1010", "3000", 1_000_000n), memo: "Owner investment" });
    const b = await postJournalEntry(companyId, actor, entry("2026-01-10", "1010", "4100", 250_000n));
    const c = await postJournalEntry(companyId, actor, entry("2026-01-12", "6500", "1010", 120_000n));
    expect([a.number, b.number, c.number]).toEqual([1, 2, 3]);
  });

  it("computes balances, trial balance and P&L", async () => {
    const rows = await accountBalances(companyId);
    const bank = rows.find((r) => r.code === "1010")!;
    expect(bank.balance).toBe(1_130_000n);
    const tb = await trialBalance(companyId);
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebit).toBe(1_250_000n);
    const pl = await profitAndLoss(companyId, new Date("2026-01-01"), new Date("2026-12-31"));
    expect(pl.totalIncome).toBe(250_000n);
    expect(pl.totalExpenses).toBe(120_000n);
    expect(pl.netIncome).toBe(130_000n);
  });

  it("rejects unbalanced entries before touching the database", async () => {
    const before = await db.journalEntry.count();
    await expect(
      postJournalEntry(companyId, actor, {
        date: new Date("2026-02-01"),
        lines: [
          { accountId: acct["1010"], debit: 100n, credit: 0n },
          { accountId: acct["4000"], debit: 0n, credit: 99n },
        ],
      }),
    ).rejects.toThrow(/equal/);
    expect(await db.journalEntry.count()).toBe(before);
  });

  it("database itself refuses unbalanced or edited lines", async () => {
    await expect(
      db.journalEntry.create({
        data: {
          companyId, number: 999, date: new Date("2026-02-01"), createdById: actor.userId,
          lines: { create: [
            { accountId: acct["1010"], debit: 100n, position: 0 },
            { accountId: acct["4000"], credit: 50n, position: 1 },
          ] },
        },
      }),
    ).rejects.toThrow(/unbalanced/);
    const line = await db.journalLine.findFirstOrThrow({ where: { entry: { companyId } } });
    await expect(db.journalLine.update({ where: { id: line.id }, data: { debit: 1n } })).rejects.toThrow(/cannot be modified/);
  });

  it("reverses an entry instead of editing it, exactly once", async () => {
    const e = await postJournalEntry(companyId, actor, entry("2026-01-20", "6600", "1010", 4_999n));
    const r = await reverseJournalEntry(companyId, actor, e.id);
    expect(r.reversalOfId).toBe(e.id);
    const orig = await db.journalEntry.findUniqueOrThrow({ where: { id: e.id } });
    expect(orig.status).toBe("REVERSED");
    const soft = (await accountBalances(companyId)).find((x) => x.code === "6600")!;
    expect(soft.balance).toBe(0n);
    await expect(reverseJournalEntry(companyId, actor, e.id)).rejects.toThrow(/already/);
    await expect(reverseJournalEntry(companyId, actor, r.id)).rejects.toThrow(/can't itself/);
  });

  it("blocks postings on or before the lock date", async () => {
    await db.company.update({ where: { id: companyId }, data: { lockDate: new Date("2026-01-31") } });
    await expect(postJournalEntry(companyId, actor, entry("2026-01-31", "1010", "4100", 1n))).rejects.toThrow(/lock date/);
    await postJournalEntry(companyId, actor, entry("2026-02-01", "1010", "4100", 1n));
    await db.company.update({ where: { id: companyId }, data: { lockDate: null } });
  });

  it("won't deactivate an account with a balance or a system account", async () => {
    await expect(updateAccount(companyId, actor, acct["1010"], { isActive: false })).rejects.toThrow(/zero balance/);
    await expect(updateAccount(companyId, actor, acct["1100"], { isActive: false })).rejects.toThrow(/System/);
    await updateAccount(companyId, actor, acct["1020"], { isActive: false });
  });

  it("gives unique numbers under concurrent posting", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => postJournalEntry(companyId, actor, entry("2026-03-01", "1010", "4100", 100n))),
    );
    const nums = results.map((r) => r.number);
    expect(new Set(nums).size).toBe(10);
    expect((await trialBalance(companyId)).balanced).toBe(true);
  });
});

describe("balance sheet", () => {
  it("balances: assets = liabilities + equity + earnings", async () => {
    const { balanceSheet } = await import("@/lib/ledger/service");
    await postJournalEntry(companyId, actor, entry("2025-11-01", "1010", "4100", 70_000n)); // prior fiscal year
    await postJournalEntry(companyId, actor, entry("2026-04-01", "1010", "2500", 500_000n)); // loan
    const bs = await balanceSheet(companyId, new Date("2026-12-31"), new Date("2026-01-01"));
    expect(bs.balanced).toBe(true);
    expect(bs.priorEarnings).toBe(70_000n);
    expect(bs.totalLiabilities).toBe(500_000n);
  });
});

describe("team rules", () => {
  it("never leaves a company without an owner and respects role limits", async () => {
    const team = await import("@/lib/team");
    const ownerM = await db.membership.findFirstOrThrow({ where: { companyId, role: "OWNER" } });
    await expect(team.changeRole(companyId, actor, "OWNER", ownerM.id, "ADMIN")).rejects.toThrow(/at least one owner/);
    await expect(team.removeMember(companyId, actor, "OWNER", ownerM.id)).rejects.toThrow(/at least one owner/);
    await expect(team.inviteMember(companyId, actor, "ADMIN", "x@y.test", "OWNER")).rejects.toThrow(/can't give/);
    const r = await team.inviteMember(companyId, actor, "OWNER", "New.Person@Example.test", "ACCOUNTANT");
    expect(r.added).toBe(false);
    expect(await db.invite.count({ where: { companyId, email: "new.person@example.test" } })).toBe(1);
  });
});
