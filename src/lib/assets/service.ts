// Fixed assets: a register, monthly straight-line depreciation, and disposal.
import type { FixedAsset } from "@prisma/client";
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";
import { activeAccount, DEPOSIT_DETAIL_TYPES, ensureAccount, money } from "../documents/shared";

// ---------------------------------------------------------------- schedule maths (pure)

/** Months from the purchase month to `through`, counting both (the purchase month is a full month). */
export function monthsElapsed(purchase: Date, through: Date): number {
  const p = toLedgerDate(purchase), t = toLedgerDate(through);
  return Math.max(0, (t.getUTCFullYear() - p.getUTCFullYear()) * 12 + (t.getUTCMonth() - p.getUTCMonth()) + 1);
}

/** Depreciation owed by the end of `months` months: straight line, the last month takes the remainder. */
export function depreciationThrough(a: Pick<FixedAsset, "cost" | "salvage" | "lifeMonths">, months: number): bigint {
  const base = a.cost - a.salvage;
  if (months >= a.lifeMonths) return base;
  return (base * BigInt(months)) / BigInt(a.lifeMonths);
}

/** Last day of the month of `d`. */
export function monthEnd(d: Date): Date {
  const x = toLedgerDate(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0));
}

export function bookValue(a: Pick<FixedAsset, "cost" | "depreciated">) {
  return a.cost - a.depreciated;
}

// ---------------------------------------------------------------- register

export interface AssetInput {
  name: string;
  description?: string | null;
  assetAccountId: string;
  accumAccountId?: string | null;
  expenseAccountId?: string | null;
  purchaseDate: Date;
  cost: bigint;
  salvage: bigint;
  lifeMonths: number;
}

/**
 * Add an asset to the register. The purchase itself is recorded as usual (a bill, expense or
 * journal entry to the asset account); the register only drives depreciation.
 */
export async function saveAsset(companyId: string, actor: Actor, input: AssetInput, id?: string) {
  return db.$transaction(async (tx) => {
    const name = input.name.trim();
    if (!name) throw new LedgerError("Name the asset.");
    if (input.cost <= 0n) throw new LedgerError("Enter what the asset cost.");
    if (input.salvage < 0n || input.salvage >= input.cost) throw new LedgerError("The salvage value must be less than the cost.");
    if (!Number.isInteger(input.lifeMonths) || input.lifeMonths < 1 || input.lifeMonths > 1200) throw new LedgerError("Useful life must be between 1 and 1,200 months.");
    const clash = await tx.fixedAsset.findFirst({ where: { companyId, name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already an asset called "${name}".`);
    const asset = await activeAccount(tx, companyId, input.assetAccountId, "the asset account");
    if (asset.type !== "ASSET" || [...DEPOSIT_DETAIL_TYPES, "Accounts receivable", "Inventory"].includes(asset.detailType)) throw new LedgerError("Choose a fixed asset account for the cost.");
    const accum = input.accumAccountId
      ? await activeAccount(tx, companyId, input.accumAccountId, "an accumulated depreciation account")
      : (await tx.account.findFirst({ where: { companyId, isActive: true, type: "ASSET", name: { equals: "Accumulated depreciation", mode: "insensitive" } } }))
        ?? await ensureAccount(tx, companyId, { detailType: "Accumulated depreciation", type: "ASSET", code: "1590", name: "Accumulated depreciation" });
    if (accum.type !== "ASSET" || accum.id === asset.id) throw new LedgerError("Accumulated depreciation must be a separate asset account.");
    const expense = input.expenseAccountId
      ? await activeAccount(tx, companyId, input.expenseAccountId, "a depreciation expense account")
      : await ensureAccount(tx, companyId, { detailType: "Depreciation", type: "EXPENSE", code: "6950", name: "Depreciation" });
    if (expense.type !== "EXPENSE") throw new LedgerError("Depreciation must go to an expense account.");
    const data = {
      name, description: input.description || null, assetAccountId: asset.id, accumAccountId: accum.id, expenseAccountId: expense.id,
      purchaseDate: toLedgerDate(input.purchaseDate), cost: input.cost, salvage: input.salvage, lifeMonths: input.lifeMonths,
    };
    if (id) {
      const before = await tx.fixedAsset.findFirst({ where: { id, companyId } });
      if (!before) throw new LedgerError("Asset not found.");
      if (before.depreciated > 0n && (before.cost !== data.cost || before.salvage !== data.salvage || before.lifeMonths !== data.lifeMonths || before.purchaseDate.getTime() !== data.purchaseDate.getTime() || before.accumAccountId !== data.accumAccountId || before.expenseAccountId !== data.expenseAccountId)) {
        throw new LedgerError("Depreciation has been posted for this asset, so only its name and description can change. Undo the depreciation runs first.");
      }
      const after = await tx.fixedAsset.update({ where: { id }, data });
      await audit(tx, companyId, actor, { action: "asset.update", entityType: "FixedAsset", entityId: id, summary: `Updated asset ${name}`, before, after });
      return after;
    }
    const a = await tx.fixedAsset.create({ data: { ...data, companyId } });
    await audit(tx, companyId, actor, { action: "asset.create", entityType: "FixedAsset", entityId: a.id, summary: `Added asset ${name}, ${money(input.cost, (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency)}`, after: a });
    return a;
  });
}

/** What a depreciation run through `through` would post, asset by asset. */
export async function previewDepreciation(companyId: string, through: Date) {
  const end = monthEnd(through);
  const assets = await db.fixedAsset.findMany({ where: { companyId, status: "ACTIVE", purchaseDate: { lte: end } }, orderBy: { name: "asc" } });
  return assets.map((a) => {
    const due = depreciationThrough(a, monthsElapsed(a.purchaseDate, end));
    return { asset: a, amount: due - a.depreciated, months: monthsElapsed(a.purchaseDate, end) };
  }).filter((x) => x.amount > 0n);
}

/** Post one journal entry with every active asset's depreciation up to the end of `through`'s month. */
export async function runDepreciation(companyId: string, actor: Actor, through: Date) {
  const end = monthEnd(through);
  return db.$transaction(async (tx) => {
    const later = await tx.depreciationRun.findFirst({ where: { companyId, throughDate: { gte: end } } });
    if (later) throw new LedgerError(`Depreciation has already been posted through ${later.throughDate.toISOString().slice(0, 10)}.`);
    const plan = await previewDepreciation(companyId, end);
    if (plan.length === 0) throw new LedgerError("There's no depreciation to post for that period.");
    const lines: LineInput[] = [];
    for (const p of plan) {
      lines.push({ accountId: p.asset.expenseAccountId, debit: p.amount, credit: 0n, description: `Depreciation · ${p.asset.name}` });
      lines.push({ accountId: p.asset.accumAccountId, debit: 0n, credit: p.amount, description: `Depreciation · ${p.asset.name}` });
    }
    const total = plan.reduce((s, p) => s + p.amount, 0n);
    const label = `Depreciation through ${end.toISOString().slice(0, 10)}`;
    const entry = await postEntryTx(tx, companyId, actor, { date: end, memo: label, source: "depreciation", lines });
    const run = await tx.depreciationRun.create({
      data: { companyId, throughDate: end, total, journalEntryId: entry.id, createdById: actor.userId, charges: { create: plan.map((p) => ({ assetId: p.asset.id, months: p.months, amount: p.amount })) } },
    });
    for (const p of plan) {
      const n = await tx.$executeRaw`UPDATE "FixedAsset" SET depreciated = depreciated + ${p.amount} WHERE id = ${p.asset.id} AND depreciated = ${p.asset.depreciated} AND status = 'ACTIVE'`;
      if (n !== 1) throw new LedgerError("An asset changed while depreciation was running. Try again.");
    }
    await audit(tx, companyId, actor, { action: "depreciation.run", entityType: "DepreciationRun", entityId: run.id, summary: `${label}: ${money(total, (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency)} on ${plan.length} asset${plan.length === 1 ? "" : "s"}`, after: run });
    return run;
  });
}

/** Undo the most recent depreciation run (only the latest, so the schedule stays in order). */
export async function undoDepreciation(companyId: string, actor: Actor, runId: string) {
  return db.$transaction(async (tx) => {
    const latest = await tx.depreciationRun.findFirst({ where: { companyId }, orderBy: { throughDate: "desc" }, include: { charges: { include: { asset: true } } } });
    if (!latest || latest.id !== runId) throw new LedgerError("Only the latest depreciation run can be undone.");
    if (latest.charges.some((c) => c.asset.status === "DISPOSED")) throw new LedgerError("An asset in this run has since been disposed of. Undo the disposal first.");
    await reverseEntryTx(tx, companyId, actor, latest.journalEntryId, { memo: `Undo depreciation through ${latest.throughDate.toISOString().slice(0, 10)}` });
    for (const c of latest.charges) await tx.fixedAsset.update({ where: { id: c.assetId }, data: { depreciated: { decrement: c.amount } } });
    await tx.depreciationRun.delete({ where: { id: latest.id } });
    await audit(tx, companyId, actor, { action: "depreciation.undo", entityType: "DepreciationRun", entityId: latest.id, summary: `Undid depreciation through ${latest.throughDate.toISOString().slice(0, 10)}`, before: latest });
  });
}

/**
 * Sell or scrap an asset: take its cost and accumulated depreciation off the books, record any
 * money received, and post the difference as a gain or loss.
 */
export async function disposeAsset(companyId: string, actor: Actor, id: string, input: { date: Date; proceeds: bigint; depositAccountId?: string | null }) {
  return db.$transaction(async (tx) => {
    const a = await tx.fixedAsset.findFirst({ where: { id, companyId } });
    if (!a) throw new LedgerError("Asset not found.");
    if (a.status === "DISPOSED") throw new LedgerError("This asset has already been disposed of.");
    if (input.proceeds < 0n) throw new LedgerError("The sale price can't be negative.");
    if (toLedgerDate(input.date) < a.purchaseDate) throw new LedgerError("The disposal date can't be before the purchase date.");
    const gainAcct = await ensureAccount(tx, companyId, { detailType: "Gain or loss on assets", type: "INCOME", code: "4950", name: "Gain or loss on sale of assets" });
    const label = `Disposal of ${a.name}`;
    const lines: LineInput[] = [];
    if (input.proceeds > 0n) {
      if (!input.depositAccountId) throw new LedgerError("Choose where the money from the sale went.");
      const dep = await activeAccount(tx, companyId, input.depositAccountId, "a deposit account");
      if (!DEPOSIT_DETAIL_TYPES.includes(dep.detailType)) throw new LedgerError("Deposit the sale into a bank or cash account.");
      lines.push({ accountId: dep.id, debit: input.proceeds, credit: 0n, description: label });
    }
    if (a.depreciated > 0n) lines.push({ accountId: a.accumAccountId, debit: a.depreciated, credit: 0n, description: label });
    lines.push({ accountId: a.assetAccountId, debit: 0n, credit: a.cost, description: label });
    const gain = input.proceeds - (a.cost - a.depreciated);
    if (gain > 0n) lines.push({ accountId: gainAcct.id, debit: 0n, credit: gain, description: label });
    if (gain < 0n) lines.push({ accountId: gainAcct.id, debit: -gain, credit: 0n, description: label });
    const entry = await postEntryTx(tx, companyId, actor, { date: input.date, memo: label, source: "asset disposal", lines });
    const after = await tx.fixedAsset.update({ where: { id }, data: { status: "DISPOSED", disposedAt: toLedgerDate(input.date), disposalEntryId: entry.id } });
    await audit(tx, companyId, actor, { action: "asset.dispose", entityType: "FixedAsset", entityId: id, summary: `${label} (${gain >= 0n ? "gain" : "loss"} ${money(gain < 0n ? -gain : gain, (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency)})`, before: a, after });
    return after;
  });
}

export async function undoDisposal(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.fixedAsset.findFirst({ where: { id, companyId } });
    if (!a || a.status !== "DISPOSED" || !a.disposalEntryId) throw new LedgerError("This asset hasn't been disposed of.");
    await reverseEntryTx(tx, companyId, actor, a.disposalEntryId, { memo: `Undo disposal of ${a.name}` });
    await tx.fixedAsset.update({ where: { id }, data: { status: "ACTIVE", disposedAt: null, disposalEntryId: null } });
    await audit(tx, companyId, actor, { action: "asset.undispose", entityType: "FixedAsset", entityId: id, summary: `Undid the disposal of ${a.name}` });
  });
}
