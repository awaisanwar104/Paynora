// Classes, locations and budgets.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { accountBalances } from "../ledger/service";
import { LedgerError } from "../ledger/validate";

// ---------------------------------------------------------------- classes and locations

export type TagKind = "class" | "location";

export async function saveTag(companyId: string, actor: Actor, kind: TagKind, input: { name: string; isActive?: boolean }, id?: string) {
  const name = input.name.trim();
  if (!name) throw new LedgerError("Enter a name.");
  if (name.length > 80) throw new LedgerError("Keep the name under 80 characters.");
  const label = kind === "class" ? "class" : "location";
  return db.$transaction(async (tx) => {
    const model = (kind === "class" ? tx.trackingClass : tx.location) as unknown as typeof tx.location;
    const clash = await model.findFirst({ where: { companyId, name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a ${label} called "${name}".`);
    if (!id) {
      const t = await model.create({ data: { companyId, name, isActive: input.isActive ?? true } });
      await audit(tx, companyId, actor, { action: `${label}.create`, entityType: kind === "class" ? "Class" : "Location", entityId: t.id, summary: `Added ${label} ${name}`, after: t });
      return t;
    }
    const before = await model.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError(`That ${label} doesn't exist.`);
    const after = await model.update({ where: { id }, data: { name, isActive: input.isActive ?? before.isActive } });
    await audit(tx, companyId, actor, { action: `${label}.update`, entityType: kind === "class" ? "Class" : "Location", entityId: id, summary: `Updated ${label} ${name}`, before, after });
    return after;
  });
}

export async function tagOptions(companyId: string) {
  const [classes, locations] = await Promise.all([
    db.trackingClass.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.location.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { classes, locations };
}

// ---------------------------------------------------------------- budgets

/** First and last day of month `i` (1–12) of the fiscal year that starts in `year`. */
export function fiscalMonth(year: number, startMonth: number, i: number) {
  const from = new Date(Date.UTC(year, startMonth - 1 + i - 1, 1));
  const to = new Date(Date.UTC(year, startMonth - 1 + i, 0));
  return { from, to, label: from.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }) };
}

export interface BudgetInput {
  name: string;
  fiscalYear: number;
  classId?: string | null;
  locationId?: string | null;
  /** accountId → 12 monthly amounts (minor units, natural direction). */
  amounts: Record<string, bigint[]>;
}

export async function saveBudget(companyId: string, actor: Actor, input: BudgetInput, id?: string) {
  const name = input.name.trim();
  if (!name) throw new LedgerError("Give the budget a name.");
  if (!Number.isInteger(input.fiscalYear) || input.fiscalYear < 2000 || input.fiscalYear > 2100) throw new LedgerError("Choose a fiscal year.");
  return db.$transaction(async (tx) => {
    const clash = await tx.budget.findFirst({ where: { companyId, name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a budget called "${name}".`);
    if (input.classId && !(await tx.trackingClass.findFirst({ where: { id: input.classId, companyId } }))) throw new LedgerError("That class doesn't exist.");
    if (input.locationId && !(await tx.location.findFirst({ where: { id: input.locationId, companyId } }))) throw new LedgerError("That location doesn't exist.");
    const accountIds = Object.keys(input.amounts);
    const accounts = await tx.account.findMany({ where: { companyId, id: { in: accountIds } } });
    if (accounts.length !== accountIds.length || accounts.some((a) => a.type !== "INCOME" && a.type !== "EXPENSE")) {
      throw new LedgerError("Budgets cover income and expense accounts only.");
    }
    const lines = Object.entries(input.amounts).flatMap(([accountId, months]) => {
      if (months.length !== 12) throw new LedgerError("Each account needs twelve months.");
      return months.map((amount, i) => ({ accountId, month: i + 1, amount })).filter((l) => l.amount !== 0n);
    });
    const data = { name, fiscalYear: input.fiscalYear, classId: input.classId || null, locationId: input.locationId || null };
    let budgetId = id;
    if (id) {
      const before = await tx.budget.findFirst({ where: { id, companyId } });
      if (!before) throw new LedgerError("Budget not found.");
      await tx.budget.update({ where: { id }, data });
      await tx.budgetLine.deleteMany({ where: { budgetId: id } });
    } else {
      budgetId = (await tx.budget.create({ data: { ...data, companyId } })).id;
    }
    await tx.budgetLine.createMany({ data: lines.map((l) => ({ ...l, budgetId: budgetId! })) });
    const total = lines.reduce((s, l) => s + l.amount, 0n);
    await audit(tx, companyId, actor, { action: id ? "budget.update" : "budget.create", entityType: "Budget", entityId: budgetId!, summary: `${id ? "Updated" : "Created"} budget ${name} (${lines.length} amounts)`, after: { ...data, total } });
    return budgetId!;
  });
}

export async function deleteBudget(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const b = await tx.budget.findFirst({ where: { id, companyId } });
    if (!b) throw new LedgerError("Budget not found.");
    await tx.budget.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "budget.delete", entityType: "Budget", entityId: id, summary: `Deleted budget ${b.name}`, before: b });
  });
}

/** Budget against what actually happened, month by month, for the budget's class or location. */
export async function budgetVsActual(companyId: string, budgetId: string, fyStartMonth: number) {
  const budget = await db.budget.findFirst({ where: { id: budgetId, companyId }, include: { lines: { include: { account: true } }, class: true, location: true } });
  if (!budget) return null;
  const months = Array.from({ length: 12 }, (_, i) => fiscalMonth(budget.fiscalYear, fyStartMonth, i + 1));
  const filter = { classId: budget.classId, locationId: budget.locationId };
  const actualSets = await Promise.all(months.map((m) => accountBalances(companyId, m, filter)));
  const accountIds = new Set(budget.lines.map((l) => l.accountId));
  for (const set of actualSets) for (const a of set) if ((a.type === "INCOME" || a.type === "EXPENSE") && a.balance !== 0n) accountIds.add(a.id);
  const all = actualSets[0].filter((a) => accountIds.has(a.id));
  const rows = all.map((a) => {
    const budgeted = months.map((_, i) => budget.lines.find((l) => l.accountId === a.id && l.month === i + 1)?.amount ?? 0n);
    const actual = actualSets.map((s) => s.find((x) => x.id === a.id)!.balance);
    return { account: a, budgeted, actual };
  });
  return { budget, months, rows };
}
