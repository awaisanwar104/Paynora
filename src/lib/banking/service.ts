// Banking: statement lines come in for review, then each is added to the books (a new journal
// entry), matched to an entry that already exists, or excluded. Undoing reverses what was posted.
import type { Account, BankTransaction, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, naturalBalance, toLedgerDate } from "../ledger/validate";
import { formatAmount } from "../money";
import { fingerprints, type StatementRow } from "./parse";
import { keywordDetailType, payeeKey, payeeName, ruleMatches } from "./categorize";

export const BANK_DETAIL_TYPES = ["Bank", "Cash", "Credit card"];
const NOT_A_CATEGORY = ["Accounts receivable", "Accounts payable"];

async function bankAccount(tx: Tx | typeof db, companyId: string, id: string): Promise<Account> {
  const a = await tx.account.findFirst({ where: { id, companyId } });
  if (!a || !BANK_DETAIL_TYPES.includes(a.detailType)) throw new LedgerError("Choose a bank, cash or credit card account.");
  return a;
}

const money = (v: bigint, cur: string) => formatAmount(v, cur, { symbol: true });

// ---------------------------------------------------------------- import

export interface ImportInput {
  accountId: string;
  fileName: string;
  format: "csv" | "ofx";
  rows: StatementRow[];
}

export async function importStatement(companyId: string, actor: Actor, input: ImportInput) {
  if (input.rows.length === 0) throw new LedgerError("The file has no transactions to import.");
  if (input.rows.length > 5000) throw new LedgerError("Import at most 5,000 lines at a time.");
  for (const r of input.rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.amount === 0n) throw new LedgerError("The file has a line without a valid date or amount.");
  }
  const result = await db.$transaction(async (tx) => {
    const account = await bankAccount(tx, companyId, input.accountId);
    const fps = fingerprints(input.rows);
    const imp = await tx.bankImport.create({
      data: { companyId, accountId: account.id, fileName: input.fileName.slice(0, 200), format: input.format, rowCount: input.rows.length, added: 0, duplicates: 0, createdById: actor.userId },
    });
    const created = await tx.bankTransaction.createMany({
      data: input.rows.map((r, i) => ({
        companyId,
        accountId: account.id,
        importId: imp.id,
        date: toLedgerDate(new Date(r.date + "T00:00:00Z")),
        description: r.description.slice(0, 300),
        amount: r.amount,
        fitId: r.fitId ?? null,
        fingerprint: fps[i],
      })),
      skipDuplicates: true,
    });
    const dup = input.rows.length - created.count;
    await tx.bankImport.update({ where: { id: imp.id }, data: { added: created.count, duplicates: dup } });
    await audit(tx, companyId, actor, { action: "bank.import", entityType: "BankImport", entityId: imp.id, summary: `Imported ${created.count} lines into ${account.name} from ${input.fileName}${dup ? ` (${dup} already there)` : ""}` });
    return { importId: imp.id, added: created.count, duplicates: dup };
  });
  const auto = await refreshSuggestions(companyId, actor, { importId: result.importId });
  return { ...result, autoAdded: auto };
}

// ---------------------------------------------------------------- suggestions

/**
 * Work out a suggested category and payee for lines waiting for review. Rules first, then what the
 * same payee was categorized as before, then well-known merchants. Rules marked "add automatically"
 * post straight away. Returns how many were posted automatically.
 */
export async function refreshSuggestions(companyId: string, actor: Actor, scope: { importId?: string } = {}) {
  const [pending, rules, history, accounts] = await Promise.all([
    db.bankTransaction.findMany({ where: { companyId, status: "FOR_REVIEW", ...(scope.importId ? { importId: scope.importId } : {}) } }),
    db.bankRule.findMany({ where: { companyId, isActive: true }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] }),
    db.bankTransaction.findMany({ where: { companyId, status: "ADDED", categoryAccountId: { not: null } }, select: { description: true, amount: true, categoryAccountId: true }, orderBy: { date: "desc" }, take: 5000 }),
    db.account.findMany({ where: { companyId, isActive: true }, select: { id: true, type: true, detailType: true, code: true } }),
  ]);
  const learned = new Map<string, Map<string, number>>();
  for (const h of history) {
    const k = `${payeeKey(h.description)}|${h.amount > 0n ? "in" : "out"}`;
    if (!k.startsWith("|")) {
      const m = learned.get(k) ?? new Map();
      m.set(h.categoryAccountId!, (m.get(h.categoryAccountId!) ?? 0) + 1);
      learned.set(k, m);
    }
  }
  const byDetail = (d: string) => accounts.filter((a) => a.type === "EXPENSE" && a.detailType === d).sort((a, b) => a.code.localeCompare(b.code))[0]?.id;
  const active = new Set(accounts.map((a) => a.id));
  const toAuto: string[] = [];
  for (const t of pending) {
    if (t.suggestionSource === "manual") continue; // never overwrite a category picked by hand
    let category: string | undefined, source: string | undefined, ruleId: string | null = null, payee: string | null = null;
    const rule = rules.find((r) => ruleMatches(r, t));
    if (rule && active.has(rule.categoryAccountId)) {
      category = rule.categoryAccountId; source = "rule"; ruleId = rule.id; payee = rule.payee;
      if (rule.autoAdd) toAuto.push(t.id);
    } else {
      const counts = learned.get(`${payeeKey(t.description)}|${t.amount > 0n ? "in" : "out"}`);
      const best = counts && [...counts].filter(([id]) => active.has(id)).sort((a, b) => b[1] - a[1])[0];
      if (best) { category = best[0]; source = "history"; }
      else if (t.amount < 0n) {
        const d = keywordDetailType(t.description);
        const id = d ? byDetail(d) : undefined;
        if (id) { category = id; source = "keyword"; }
      }
    }
    await db.bankTransaction.update({
      where: { id: t.id },
      data: { categoryAccountId: category ?? null, suggestionSource: source ?? null, ruleId, payee: payee ?? t.payee ?? (payeeName(t.description) || null) },
    });
  }
  let auto = 0;
  for (const id of toAuto) {
    try { await addTransaction(companyId, actor, id, {}); auto++; } catch { /* left for review, e.g. a locked period */ }
  }
  return auto;
}

/** Remember a category chosen by hand, without posting. */
export async function setCategory(companyId: string, txnId: string, categoryAccountId: string | null, payee?: string | null) {
  const t = await db.bankTransaction.findFirst({ where: { id: txnId, companyId, status: "FOR_REVIEW" } });
  if (!t) throw new LedgerError("That line is no longer waiting for review.");
  return db.bankTransaction.update({ where: { id: t.id }, data: { categoryAccountId, suggestionSource: "manual", ruleId: null, ...(payee !== undefined ? { payee } : {}) } });
}

// ---------------------------------------------------------------- add, match, exclude, undo

export async function addTransaction(companyId: string, actor: Actor, txnId: string, input: { categoryAccountId?: string; payee?: string | null; memo?: string | null }) {
  return db.$transaction(async (tx) => {
    const t = await tx.bankTransaction.findFirst({ where: { id: txnId, companyId }, include: { account: true } });
    if (!t) throw new LedgerError("Bank line not found.");
    if (t.status !== "FOR_REVIEW") throw new LedgerError("That line has already been dealt with.");
    const categoryId = input.categoryAccountId || t.categoryAccountId;
    if (!categoryId) throw new LedgerError("Choose a category first.");
    const cat = await tx.account.findFirst({ where: { id: categoryId, companyId } });
    if (!cat || !cat.isActive) throw new LedgerError("Choose an active category.");
    if (cat.id === t.accountId) throw new LedgerError("The category can't be the bank account itself.");
    if (NOT_A_CATEGORY.includes(cat.detailType)) {
      throw new LedgerError(`${cat.name} is kept in step by invoices and bills. Record the payment there, then match this line to it.`);
    }
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { currency: true } });
    const payee = input.payee !== undefined ? input.payee : t.payee;
    const amt = t.amount < 0n ? -t.amount : t.amount;
    const into = t.amount > 0n;
    const memo = [payee, input.memo ?? t.memo].filter(Boolean).join(" · ") || t.description;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: t.date,
      memo: memo.slice(0, 500),
      reference: null,
      source: "bank",
      lines: [
        { accountId: t.accountId, debit: into ? amt : 0n, credit: into ? 0n : amt, description: t.description },
        { accountId: cat.id, debit: into ? 0n : amt, credit: into ? amt : 0n, description: t.description },
      ],
    });
    const after = await tx.bankTransaction.update({
      where: { id: t.id },
      data: { status: "ADDED", journalEntryId: entry.id, categoryAccountId: cat.id, payee: payee || null, memo: input.memo ?? t.memo },
    });
    await audit(tx, companyId, actor, { action: "bank.add", entityType: "BankTransaction", entityId: t.id, summary: `Added ${money(t.amount, company.currency)} from ${t.account.name} to ${cat.name} as entry #${entry.number}`, after });
    return { entry, txn: after };
  });
}

/** Entries already in the books that a bank line could be: same account, same amount, close in date, not yet matched. */
export async function matchCandidates(companyId: string, txnId: string) {
  const t = await db.bankTransaction.findFirst({ where: { id: txnId, companyId } });
  if (!t) return [];
  const from = new Date(t.date.getTime() - 14 * 86_400_000);
  const to = new Date(t.date.getTime() + 14 * 86_400_000);
  const lines = await db.journalLine.findMany({
    where: {
      accountId: t.accountId,
      ...(t.amount > 0n ? { debit: t.amount, credit: 0n } : { credit: -t.amount, debit: 0n }),
      entry: { companyId, status: "POSTED", reversalOfId: null, date: { gte: from, lte: to } },
    },
    include: { entry: { select: { id: true, number: true, date: true, memo: true, reference: true, source: true } } },
    take: 50,
  });
  const taken = new Set((await db.bankTransaction.findMany({ where: { companyId, accountId: t.accountId, journalEntryId: { in: lines.map((l) => l.entryId) } }, select: { journalEntryId: true } })).map((x) => x.journalEntryId));
  return lines
    .filter((l) => !taken.has(l.entryId))
    .sort((a, b) => Math.abs(a.entry.date.getTime() - t.date.getTime()) - Math.abs(b.entry.date.getTime() - t.date.getTime()))
    .map((l) => ({ entryId: l.entryId, number: l.entry.number, date: l.entry.date, memo: l.entry.memo, reference: l.entry.reference, source: l.entry.source }));
}

export async function matchTransaction(companyId: string, actor: Actor, txnId: string, entryId: string) {
  const candidates = await matchCandidates(companyId, txnId);
  const c = candidates.find((x) => x.entryId === entryId);
  if (!c) throw new LedgerError("That entry doesn't match this bank line (amount, account or date), or is already matched.");
  return db.$transaction(async (tx) => {
    const t = await tx.bankTransaction.findFirst({ where: { id: txnId, companyId, status: "FOR_REVIEW" } });
    if (!t) throw new LedgerError("That line has already been dealt with.");
    const after = await tx.bankTransaction.update({ where: { id: t.id }, data: { status: "MATCHED", journalEntryId: entryId, categoryAccountId: null, suggestionSource: null } });
    await audit(tx, companyId, actor, { action: "bank.match", entityType: "BankTransaction", entityId: t.id, summary: `Matched bank line "${t.description}" to entry #${c.number}`, after });
    return after;
  });
}

export async function excludeTransaction(companyId: string, actor: Actor, txnId: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.bankTransaction.findFirst({ where: { id: txnId, companyId, status: "FOR_REVIEW" } });
    if (!t) throw new LedgerError("That line has already been dealt with.");
    const after = await tx.bankTransaction.update({ where: { id: t.id }, data: { status: "EXCLUDED" } });
    await audit(tx, companyId, actor, { action: "bank.exclude", entityType: "BankTransaction", entityId: t.id, summary: `Excluded bank line "${t.description}"` });
    return after;
  });
}

/** Send a line back to review. Added lines have their entry reversed; matched lines are just unlinked. */
export async function undoTransaction(companyId: string, actor: Actor, txnId: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.bankTransaction.findFirst({ where: { id: txnId, companyId } });
    if (!t) throw new LedgerError("Bank line not found.");
    if (t.status === "FOR_REVIEW") throw new LedgerError("That line is already waiting for review.");
    if (t.journalEntryId) {
      const cleared = await tx.reconciledLine.count({ where: { line: { entryId: t.journalEntryId, accountId: t.accountId } } });
      if (cleared) throw new LedgerError("This line is part of a finished reconciliation. Undo the reconciliation first.");
    }
    if (t.status === "ADDED" && t.journalEntryId) {
      await reverseEntryTx(tx, companyId, actor, t.journalEntryId, { memo: `Undo of bank line "${t.description}"` });
    }
    const after = await tx.bankTransaction.update({ where: { id: t.id }, data: { status: "FOR_REVIEW", journalEntryId: null, suggestionSource: t.status === "ADDED" ? "manual" : t.suggestionSource } });
    await audit(tx, companyId, actor, { action: "bank.undo", entityType: "BankTransaction", entityId: t.id, summary: `Sent bank line "${t.description}" back to review`, before: { status: t.status } });
    return after;
  });
}

// ---------------------------------------------------------------- rules

export interface RuleInput {
  name: string;
  priority?: number;
  bankAccountId?: string | null;
  direction: "ANY" | "IN" | "OUT";
  contains: string;
  amountMin?: bigint | null;
  amountMax?: bigint | null;
  categoryAccountId: string;
  payee?: string | null;
  autoAdd: boolean;
  isActive?: boolean;
}

export async function saveRule(companyId: string, actor: Actor, input: RuleInput, id?: string) {
  if (!input.contains.trim()) throw new LedgerError("Enter the text to look for.");
  if (input.amountMin != null && input.amountMax != null && input.amountMin > input.amountMax) throw new LedgerError("The smallest amount is more than the largest.");
  const cat = await db.account.findFirst({ where: { id: input.categoryAccountId, companyId, isActive: true } });
  if (!cat) throw new LedgerError("Choose a category.");
  if (NOT_A_CATEGORY.includes(cat.detailType) || BANK_DETAIL_TYPES.includes(cat.detailType) && cat.id === input.bankAccountId) throw new LedgerError(`${cat.name} can't be a rule's category.`);
  if (input.bankAccountId) await bankAccount(db, companyId, input.bankAccountId);
  const data = {
    name: input.name.trim() || input.contains.trim(),
    priority: input.priority ?? 100,
    bankAccountId: input.bankAccountId || null,
    direction: input.direction,
    contains: input.contains.trim(),
    amountMin: input.amountMin ?? null,
    amountMax: input.amountMax ?? null,
    categoryAccountId: cat.id,
    payee: input.payee || null,
    autoAdd: input.autoAdd,
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  };
  const rule = await db.$transaction(async (tx) => {
    if (id) {
      const before = await tx.bankRule.findFirst({ where: { id, companyId } });
      if (!before) throw new LedgerError("Rule not found.");
      const r = await tx.bankRule.update({ where: { id }, data });
      await audit(tx, companyId, actor, { action: "bankrule.update", entityType: "BankRule", entityId: id, summary: `Updated bank rule "${r.name}"`, before, after: r });
      return r;
    }
    const r = await tx.bankRule.create({ data: { ...data, companyId } });
    await audit(tx, companyId, actor, { action: "bankrule.create", entityType: "BankRule", entityId: r.id, summary: `Created bank rule "${r.name}"`, after: r });
    return r;
  });
  await refreshSuggestions(companyId, actor);
  return rule;
}

export async function deleteRule(companyId: string, actor: Actor, id: string) {
  await db.$transaction(async (tx) => {
    const r = await tx.bankRule.findFirst({ where: { id, companyId } });
    if (!r) throw new LedgerError("Rule not found.");
    await tx.bankRule.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "bankrule.delete", entityType: "BankRule", entityId: id, summary: `Deleted bank rule "${r.name}"`, before: r });
  });
  await refreshSuggestions(companyId, actor);
}

// ---------------------------------------------------------------- reconciliation

/** Everything needed to reconcile an account up to a statement date. */
export async function reconcileState(companyId: string, accountId: string, statementDate: Date) {
  const account = await bankAccount(db, companyId, accountId);
  const last = await db.reconciliation.findFirst({ where: { accountId }, orderBy: { statementDate: "desc" } });
  const lines = await db.journalLine.findMany({
    where: { accountId, cleared: null, entry: { companyId, date: { lte: toLedgerDate(statementDate) } } },
    include: { entry: { select: { id: true, number: true, date: true, memo: true, reference: true, source: true } } },
    orderBy: [{ entry: { date: "asc" } }, { entry: { number: "asc" } }],
  });
  return {
    account,
    last,
    beginningBalance: last?.statementBalance ?? 0n,
    lines: lines.map((l) => ({ ...l, amount: naturalBalance(account.type, l.debit, l.credit) })),
  };
}

export async function finishReconciliation(companyId: string, actor: Actor & { userName: string }, input: { accountId: string; statementDate: Date; statementBalance: bigint; lineIds: string[] }) {
  return db.$transaction(async (tx) => {
    const account = await bankAccount(tx, companyId, input.accountId);
    const last = await tx.reconciliation.findFirst({ where: { accountId: account.id }, orderBy: { statementDate: "desc" } });
    const date = toLedgerDate(input.statementDate);
    if (last && date <= last.statementDate) throw new LedgerError("The statement date must be after the last reconciliation.");
    const ids = [...new Set(input.lineIds)];
    const lines = await tx.journalLine.findMany({ where: { id: { in: ids }, accountId: account.id, cleared: null, entry: { companyId, date: { lte: date } } } });
    if (lines.length !== ids.length) throw new LedgerError("Some ticked lines can't be cleared. Reload and try again.");
    const begin = last?.statementBalance ?? 0n;
    const cleared = lines.reduce((s, l) => s + naturalBalance(account.type, l.debit, l.credit), 0n);
    const diff = input.statementBalance - (begin + cleared);
    if (diff !== 0n) {
      const cur = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
      throw new LedgerError(`Off by ${money(diff, cur)}. The ticked lines must add up to the statement's ending balance.`);
    }
    const rec = await tx.reconciliation.create({
      data: {
        companyId, accountId: account.id, statementDate: date, statementBalance: input.statementBalance, beginningBalance: begin, clearedTotal: cleared,
        createdById: actor.userId, createdByName: actor.userName,
        lines: { create: ids.map((journalLineId) => ({ journalLineId })) },
      },
    });
    await audit(tx, companyId, actor, { action: "reconcile.finish", entityType: "Reconciliation", entityId: rec.id, summary: `Reconciled ${account.name} through ${date.toISOString().slice(0, 10)} (${ids.length} lines)` });
    return rec;
  });
}

/** Only the most recent reconciliation can be undone, so the chain of balances stays intact. */
export async function undoReconciliation(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const rec = await tx.reconciliation.findFirst({ where: { id, companyId }, include: { account: true } });
    if (!rec) throw new LedgerError("Reconciliation not found.");
    const later = await tx.reconciliation.count({ where: { accountId: rec.accountId, statementDate: { gt: rec.statementDate } } });
    if (later) throw new LedgerError("Undo the later reconciliations first.");
    await tx.reconciliation.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "reconcile.undo", entityType: "Reconciliation", entityId: id, summary: `Undid the ${rec.account.name} reconciliation through ${rec.statementDate.toISOString().slice(0, 10)}` });
  });
}

// ---------------------------------------------------------------- overview

export async function bankOverview(companyId: string) {
  const accounts = await db.account.findMany({ where: { companyId, isActive: true, detailType: { in: BANK_DETAIL_TYPES } }, orderBy: { code: "asc" } });
  const ids = accounts.map((a) => a.id);
  const [sums, review, lastRec] = await Promise.all([
    db.journalLine.groupBy({ by: ["accountId"], where: { accountId: { in: ids } }, _sum: { debit: true, credit: true } }),
    db.bankTransaction.groupBy({ by: ["accountId"], where: { companyId, status: "FOR_REVIEW" }, _count: true }),
    db.reconciliation.findMany({ where: { companyId }, orderBy: { statementDate: "desc" }, distinct: ["accountId"] }),
  ]);
  return accounts.map((a) => {
    const s = sums.find((x) => x.accountId === a.id)?._sum;
    return {
      ...a,
      balance: naturalBalance(a.type, s?.debit ?? 0n, s?.credit ?? 0n),
      forReview: review.find((r) => r.accountId === a.id)?._count ?? 0,
      lastReconciled: lastRec.find((r) => r.accountId === a.id) ?? null,
    };
  });
}

export type { BankTransaction, Prisma };
