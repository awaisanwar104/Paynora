// Ledger service: the only code that writes journal entries.
import type { AccountType, Prisma, Role } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { chartTemplate } from "./coa-templates";
import {
  LedgerError,
  naturalBalance,
  toLedgerDate,
  validateEntry,
  type EntryInput,
} from "./validate";

// ---------------------------------------------------------------- companies

export interface CompanyInput {
  name: string;
  legalName?: string | null;
  industry?: string | null;
  currency: string;
  fiscalYearStartMonth: number;
  country: string;
  taxId?: string | null;
}

export async function createCompany(owner: Actor, input: CompanyInput) {
  return db.$transaction(async (tx) => {
    const company = await tx.company.create({ data: { ...input } });
    await tx.membership.create({
      data: { userId: owner.userId, companyId: company.id, role: "OWNER" satisfies Role },
    });
    await tx.account.createMany({
      data: chartTemplate(input.industry).map((a) => ({
        companyId: company.id,
        code: a.code,
        name: a.name,
        type: a.type,
        detailType: a.detailType,
        isSystem: a.isSystem ?? false,
      })),
    });
    await audit(tx, company.id, owner, {
      action: "company.create",
      entityType: "Company",
      entityId: company.id,
      summary: `Created company ${company.name}`,
      after: company,
    });
    return company;
  });
}

// ---------------------------------------------------------------- accounts

export interface AccountInput {
  code: string;
  name: string;
  type: AccountType;
  detailType: string;
  description?: string | null;
  parentId?: string | null;
}

export async function createAccount(companyId: string, actor: Actor, input: AccountInput) {
  return db.$transaction(async (tx) => {
    await assertParent(tx, companyId, input.parentId, input.type);
    const exists = await tx.account.findUnique({
      where: { companyId_code: { companyId, code: input.code } },
    });
    if (exists) throw new LedgerError(`Account code ${input.code} is already used by "${exists.name}".`);
    const account = await tx.account.create({ data: { ...input, companyId } });
    await audit(tx, companyId, actor, {
      action: "account.create",
      entityType: "Account",
      entityId: account.id,
      summary: `Created account ${account.code} ${account.name}`,
      after: account,
    });
    return account;
  });
}

export async function updateAccount(
  companyId: string,
  actor: Actor,
  accountId: string,
  input: Partial<AccountInput> & { isActive?: boolean },
) {
  return db.$transaction(async (tx) => {
    const before = await tx.account.findFirst({ where: { id: accountId, companyId } });
    if (!before) throw new LedgerError("Account not found.");
    if (input.type && input.type !== before.type) {
      const used = await tx.journalLine.count({ where: { accountId } });
      if (used > 0) throw new LedgerError("You can't change the type of an account that has transactions.");
    }
    if (input.isActive === false) {
      if (before.isSystem) throw new LedgerError("System accounts can't be made inactive.");
      const bal = await balanceOf(tx, accountId);
      if (bal !== 0n) throw new LedgerError("Only accounts with a zero balance can be made inactive.");
    }
    if (input.parentId !== undefined) {
      if (input.parentId === accountId) throw new LedgerError("An account can't be its own parent.");
      await assertParent(tx, companyId, input.parentId, input.type ?? before.type);
    }
    if (input.code && input.code !== before.code) {
      const clash = await tx.account.findUnique({
        where: { companyId_code: { companyId, code: input.code } },
      });
      if (clash) throw new LedgerError(`Account code ${input.code} is already used by "${clash.name}".`);
    }
    const after = await tx.account.update({ where: { id: accountId }, data: input });
    await audit(tx, companyId, actor, {
      action: "account.update",
      entityType: "Account",
      entityId: accountId,
      summary: `Updated account ${after.code} ${after.name}`,
      before,
      after,
    });
    return after;
  });
}

async function assertParent(tx: Tx, companyId: string, parentId: string | null | undefined, type: AccountType) {
  if (!parentId) return;
  const parent = await tx.account.findFirst({ where: { id: parentId, companyId } });
  if (!parent) throw new LedgerError("Parent account not found.");
  if (parent.type !== type) throw new LedgerError("A sub-account must have the same type as its parent.");
  if (parent.parentId) throw new LedgerError("Sub-accounts can only be one level deep.");
}

async function balanceOf(tx: Tx, accountId: string): Promise<bigint> {
  const s = await tx.journalLine.aggregate({ where: { accountId }, _sum: { debit: true, credit: true } });
  return (s._sum.debit ?? 0n) - (s._sum.credit ?? 0n);
}

// ---------------------------------------------------------------- journal entries

async function loadContext(tx: Tx, companyId: string) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
  const accounts = await tx.account.findMany({
    where: { companyId },
    select: { id: true, isActive: true },
  });
  return { company, accounts: new Map(accounts.map((a) => [a.id, a])) };
}

async function nextNumber(tx: Tx, companyId: string): Promise<number> {
  // UPDATE ... RETURNING takes a row lock, so concurrent posts get unique, gap-free numbers.
  const c = await tx.company.update({
    where: { id: companyId },
    data: { nextEntryNumber: { increment: 1 } },
    select: { nextEntryNumber: true },
  });
  return c.nextEntryNumber - 1;
}

export interface Tags {
  classId?: string | null;
  locationId?: string | null;
}

type PostInput = EntryInput & { source?: string; tags?: Tags };

export async function postJournalEntry(
  companyId: string,
  actor: Actor,
  input: PostInput,
) {
  return db.$transaction((tx) => postEntryTx(tx, companyId, actor, input));
}

/** Post inside a caller's transaction (used by invoices, bills and other documents). */
export async function postEntryTx(
  tx: Tx,
  companyId: string,
  actor: Actor,
  input: PostInput,
) {
  {
    const ctx = await loadContext(tx, companyId);
    validateEntry(input, { accounts: ctx.accounts, lockDate: ctx.company.lockDate });
    await assertTags(tx, companyId, [input.tags ?? {}, ...input.lines]);
    const lines = input.lines.filter((l) => l.debit !== 0n || l.credit !== 0n);
    const number = await nextNumber(tx, companyId);
    const entry = await tx.journalEntry.create({
      data: {
        companyId,
        number,
        date: toLedgerDate(input.date),
        memo: input.memo || null,
        reference: input.reference || null,
        source: input.source ?? "manual",
        createdById: actor.userId,
        lines: {
          create: lines.map((l, i) => ({
            accountId: l.accountId,
            debit: l.debit,
            credit: l.credit,
            description: l.description || null,
            classId: l.classId ?? input.tags?.classId ?? null,
            locationId: l.locationId ?? input.tags?.locationId ?? null,
            position: i,
          })),
        },
      },
      include: { lines: true },
    });
    const total = lines.reduce((s, l) => s + l.debit, 0n);
    await audit(tx, companyId, actor, {
      action: "journal.create",
      entityType: "JournalEntry",
      entityId: entry.id,
      summary: `Posted journal entry #${number} for ${fmt(total)}`,
      after: entry,
    });
    return entry;
  }
}

/**
 * Corrections never edit history: they post a mirror-image entry and mark the original REVERSED.
 * `date` defaults to the original date (or the day after the lock date if that is locked).
 */
export async function reverseJournalEntry(
  companyId: string,
  actor: Actor,
  entryId: string,
  opts: { date?: Date; memo?: string } = {},
) {
  return db.$transaction(async (tx) => {
    const e = await tx.journalEntry.findFirst({ where: { id: entryId, companyId }, select: { source: true } });
    if (e && e.source === "bank") {
      throw new LedgerError("This entry came from a bank line. Undo it in Banking instead, so the two stay in step.");
    }
    if (e && e.source === "payroll") {
      throw new LedgerError("This entry came from payroll. Void the pay run or liability payment in Payroll instead, so the two stay in step.");
    }
    if (e && e.source !== "manual") {
      throw new LedgerError(`This entry was created by ${articleFor(e.source)} ${e.source}. Void the ${e.source} instead, so the two stay in step.`);
    }
    return reverseEntryTx(tx, companyId, actor, entryId, opts);
  });
}

function articleFor(word: string) {
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

/** Reverse inside a caller's transaction (used when voiding documents). */
export async function reverseEntryTx(
  tx: Tx,
  companyId: string,
  actor: Actor,
  entryId: string,
  opts: { date?: Date; memo?: string } = {},
) {
  {
    const original = await tx.journalEntry.findFirst({
      where: { id: entryId, companyId },
      include: { lines: { orderBy: { position: "asc" } }, reversedBy: true },
    });
    if (!original) throw new LedgerError("Journal entry not found.");
    if (original.reversalOfId) throw new LedgerError("A reversing entry can't itself be reversed.");
    if (original.status === "REVERSED" || original.reversedBy) {
      throw new LedgerError("This entry has already been reversed.");
    }
    const ctx = await loadContext(tx, companyId);
    const date = opts.date ?? original.date;
    const mirror = original.lines.map((l) => ({
      accountId: l.accountId,
      debit: l.credit,
      credit: l.debit,
      description: l.description,
      classId: l.classId,
      locationId: l.locationId,
    }));
    // Reversals may hit accounts that were since made inactive; allow that.
    const accounts = new Map([...ctx.accounts].map(([k, v]) => [k, { ...v, isActive: true }]));
    validateEntry({ date, lines: mirror }, { accounts, lockDate: ctx.company.lockDate });
    const number = await nextNumber(tx, companyId);
    const reversal = await tx.journalEntry.create({
      data: {
        companyId,
        number,
        date: toLedgerDate(date),
        memo: opts.memo || `Reversal of entry #${original.number}`,
        reference: original.reference,
        source: original.source,
        reversalOfId: original.id,
        createdById: actor.userId,
        lines: { create: mirror.map((l, i) => ({ ...l, position: i })) },
      },
    });
    await tx.journalEntry.update({ where: { id: original.id }, data: { status: "REVERSED" } });
    await audit(tx, companyId, actor, {
      action: "journal.reverse",
      entityType: "JournalEntry",
      entityId: original.id,
      summary: `Reversed journal entry #${original.number} with entry #${number}`,
      before: { status: original.status },
      after: { status: "REVERSED", reversalId: reversal.id, reversalNumber: number },
    });
    return reversal;
  }
}

/** Classes and locations used on an entry must belong to the company and be active. */
export async function assertTags(tx: Tx, companyId: string, tagged: Tags[]) {
  const classIds = [...new Set(tagged.map((t) => t.classId).filter((x): x is string => !!x))];
  const locationIds = [...new Set(tagged.map((t) => t.locationId).filter((x): x is string => !!x))];
  if (classIds.length) {
    const found = await tx.trackingClass.findMany({ where: { companyId, id: { in: classIds } } });
    if (found.length !== classIds.length) throw new LedgerError("That class doesn't exist.");
    const off = found.find((c) => !c.isActive);
    if (off) throw new LedgerError(`The class ${off.name} is inactive.`);
  }
  if (locationIds.length) {
    const found = await tx.location.findMany({ where: { companyId, id: { in: locationIds } } });
    if (found.length !== locationIds.length) throw new LedgerError("That location doesn't exist.");
    const off = found.find((c) => !c.isActive);
    if (off) throw new LedgerError(`The location ${off.name} is inactive.`);
  }
}

// ---------------------------------------------------------------- reporting

export interface AccountBalance {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  detailType: string;
  parentId: string | null;
  isActive: boolean;
  isSystem: boolean;
  debit: bigint;
  credit: bigint;
  balance: bigint; // natural direction
}

export async function accountBalances(
  companyId: string,
  range: { from?: Date; to?: Date } = {},
  filter: { classId?: string | null; locationId?: string | null } = {},
): Promise<AccountBalance[]> {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (range.from) dateFilter.gte = toLedgerDate(range.from);
  if (range.to) dateFilter.lte = toLedgerDate(range.to);
  const [accounts, sums] = await Promise.all([
    db.account.findMany({ where: { companyId }, orderBy: { code: "asc" } }),
    db.journalLine.groupBy({
      by: ["accountId"],
      where: {
        entry: { companyId, ...(range.from || range.to ? { date: dateFilter } : {}) },
        // A filter value of "none" means untagged lines.
        ...(filter.classId ? { classId: filter.classId === "none" ? null : filter.classId } : {}),
        ...(filter.locationId ? { locationId: filter.locationId === "none" ? null : filter.locationId } : {}),
      },
      _sum: { debit: true, credit: true },
    }),
  ]);
  const byId = new Map(sums.map((s) => [s.accountId, s._sum]));
  return accounts.map((a) => {
    const s = byId.get(a.id);
    const debit = s?.debit ?? 0n;
    const credit = s?.credit ?? 0n;
    return {
      id: a.id,
      code: a.code,
      name: a.name,
      type: a.type,
      detailType: a.detailType,
      parentId: a.parentId,
      isActive: a.isActive,
      isSystem: a.isSystem,
      debit,
      credit,
      balance: naturalBalance(a.type, debit, credit),
    };
  });
}

export async function trialBalance(companyId: string, asOf?: Date) {
  const rows = (await accountBalances(companyId, { to: asOf })).filter((r) => r.debit !== r.credit);
  const lines = rows.map((r) => {
    const net = r.debit - r.credit;
    return { ...r, tbDebit: net > 0n ? net : 0n, tbCredit: net < 0n ? -net : 0n };
  });
  const totalDebit = lines.reduce((s, l) => s + l.tbDebit, 0n);
  const totalCredit = lines.reduce((s, l) => s + l.tbCredit, 0n);
  return { lines, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
}

export async function profitAndLoss(companyId: string, from: Date, to: Date) {
  const rows = await accountBalances(companyId, { from, to });
  const income = rows.filter((r) => r.type === "INCOME" && r.balance !== 0n);
  const expenses = rows.filter((r) => r.type === "EXPENSE" && r.balance !== 0n);
  const totalIncome = income.reduce((s, r) => s + r.balance, 0n);
  const totalExpenses = expenses.reduce((s, r) => s + r.balance, 0n);
  return { income, expenses, totalIncome, totalExpenses, netIncome: totalIncome - totalExpenses };
}

export async function accountRegister(companyId: string, accountId: string) {
  const account = await db.account.findFirst({ where: { id: accountId, companyId } });
  if (!account) return null;
  const lines = await db.journalLine.findMany({
    where: { accountId, entry: { companyId } },
    include: { entry: { select: { id: true, number: true, date: true, memo: true, reference: true, status: true } } },
    orderBy: [{ entry: { date: "asc" } }, { entry: { number: "asc" } }, { position: "asc" }],
  });
  let running = 0n;
  const rows = lines.map((l) => {
    running += naturalBalance(account.type, l.debit, l.credit);
    return { ...l, running };
  });
  return { account, rows, balance: running };
}

function fmt(minor: bigint) {
  const abs = minor < 0n ? -minor : minor;
  return `${minor < 0n ? "-" : ""}${(abs / 100n).toLocaleString("en-US")}.${(abs % 100n).toString().padStart(2, "0")}`;
}

/**
 * Balance sheet as of a date. There are no closing entries: income and expense before the
 * current fiscal year roll into retained earnings, and this year's profit is shown separately.
 */
export async function balanceSheet(companyId: string, asOf: Date, fyStart: Date) {
  const all = await accountBalances(companyId, { to: asOf });
  const beforeFy = new Date(fyStart.getTime() - 86_400_000);
  const prior = await profitAndLoss(companyId, new Date("1900-01-01"), beforeFy);
  const current = await profitAndLoss(companyId, fyStart, asOf);
  const assets = all.filter((a) => a.type === "ASSET" && a.balance !== 0n);
  const liabilities = all.filter((a) => a.type === "LIABILITY" && a.balance !== 0n);
  const equity = all.filter((a) => a.type === "EQUITY" && a.balance !== 0n);
  const sum = (xs: AccountBalance[]) => xs.reduce((s, x) => s + x.balance, 0n);
  const totalAssets = sum(assets);
  const totalLiabilities = sum(liabilities);
  const priorEarnings = prior.netIncome;
  const currentEarnings = current.netIncome;
  const totalEquity = sum(equity) + priorEarnings + currentEarnings;
  return {
    assets, liabilities, equity,
    totalAssets, totalLiabilities, totalEquity,
    priorEarnings, currentEarnings,
    balanced: totalAssets === totalLiabilities + totalEquity,
  };
}
