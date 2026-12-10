// Recurring invoices, bills and journal entries. A template keeps the form as JSON and the next
// date it is due; `runDue` creates whatever has come due (catching up if it was missed).
import type { Prisma, RecurringKind, RecurringUnit } from "@prisma/client";
import { z } from "zod";
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { can } from "../permissions";
import { postEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { createBillTx, createInvoiceTx } from "../documents/service";
import { chargeLateFees, lateFeeCandidates } from "../documents/sales-more";

const big = z.string().regex(/^-?\d+$/, "Check the amounts.");

export const invoicePayloadSchema = z.object({
  customerId: z.string().min(1, "Choose a customer."),
  memo: z.string().max(1000).default(""),
  termsDays: z.number().int().min(0).max(365).nullable().default(null),
  classId: z.string().default(""),
  locationId: z.string().default(""),
  lines: z.array(z.object({
    itemId: z.string().default(""), accountId: z.string().default(""), description: z.string().max(500).default(""),
    quantity: big, unitPrice: big, taxRateId: z.string().default(""),
  })).min(1, "Add at least one line.").max(100),
});

export const billPayloadSchema = z.object({
  vendorId: z.string().min(1, "Choose a vendor."),
  billNumber: z.string().max(60).default(""),
  memo: z.string().max(1000).default(""),
  termsDays: z.number().int().min(0).max(365).nullable().default(null),
  classId: z.string().default(""),
  locationId: z.string().default(""),
  lines: z.array(z.object({ accountId: z.string().min(1, "Choose a category."), amount: big, description: z.string().max(300).default("") })).min(1).max(100),
});

export const journalPayloadSchema = z.object({
  memo: z.string().max(500).default(""),
  reference: z.string().max(60).default(""),
  lines: z.array(z.object({ accountId: z.string().min(1, "Choose an account."), debit: big, credit: big, description: z.string().max(300).default(""), classId: z.string().default(""), locationId: z.string().default("") })).min(2).max(100),
});

export type InvoicePayload = z.infer<typeof invoicePayloadSchema>;
export type BillPayload = z.infer<typeof billPayloadSchema>;
export type JournalPayload = z.infer<typeof journalPayloadSchema>;

const SCHEMAS = { INVOICE: invoicePayloadSchema, BILL: billPayloadSchema, JOURNAL: journalPayloadSchema } as const;

export function parsePayload(kind: RecurringKind, raw: unknown) {
  const r = SCHEMAS[kind].safeParse(raw);
  if (!r.success) throw new LedgerError(r.error.issues[0].message);
  return r.data;
}

// ---------------------------------------------------------------- schedule maths (pure)

/** The next date after `d`, keeping `anchorDay` where the month allows (31 Jan → 28 Feb → 31 Mar). */
export function advance(d: Date, every: number, unit: RecurringUnit, anchorDay: number): Date {
  const x = toLedgerDate(d);
  if (unit === "WEEK") return new Date(x.getTime() + every * 7 * 86_400_000);
  const months = unit === "MONTH" ? every : every * 12;
  const y = x.getUTCFullYear(), m = x.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(anchorDay, last)));
}

export function describeSchedule(t: { every: number; unit: RecurringUnit }) {
  const u = { WEEK: "week", MONTH: "month", YEAR: "year" }[t.unit];
  return t.every === 1 ? `Every ${u}` : `Every ${t.every} ${u}s`;
}

// ---------------------------------------------------------------- templates

export interface RecurringInput {
  name: string;
  kind: RecurringKind;
  every: number;
  unit: RecurringUnit;
  nextDate: Date;
  endDate?: Date | null;
  remaining?: number | null;
  payload: unknown;
}

export async function saveRecurring(companyId: string, actor: Actor, input: RecurringInput, id?: string) {
  const payload = parsePayload(input.kind, input.payload);
  if (!Number.isInteger(input.every) || input.every < 1 || input.every > 52) throw new LedgerError("Repeat every 1 to 52 periods.");
  if (input.endDate && toLedgerDate(input.endDate) < toLedgerDate(input.nextDate)) throw new LedgerError("The end date can't be before the next date.");
  if (input.remaining != null && (input.remaining < 1 || input.remaining > 1000)) throw new LedgerError("The number of times must be between 1 and 1,000.");
  return db.$transaction(async (tx) => {
    const clash = await tx.recurringTemplate.findFirst({ where: { companyId, name: input.name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a recurring template called "${input.name}".`);
    if ("customerId" in payload && !(await tx.customer.findFirst({ where: { id: payload.customerId, companyId } }))) throw new LedgerError("That customer doesn't exist.");
    if ("vendorId" in payload && !(await tx.vendor.findFirst({ where: { id: payload.vendorId, companyId } }))) throw new LedgerError("That vendor doesn't exist.");
    const data = {
      name: input.name, kind: input.kind, every: input.every, unit: input.unit,
      nextDate: toLedgerDate(input.nextDate), endDate: input.endDate ? toLedgerDate(input.endDate) : null,
      remaining: input.remaining ?? null, payload: { ...payload, anchorDay: toLedgerDate(input.nextDate).getUTCDate() } as Prisma.InputJsonValue,
      isActive: true, lastError: null,
    };
    const t = id
      ? await tx.recurringTemplate.update({ where: { id, companyId }, data })
      : await tx.recurringTemplate.create({ data: { ...data, companyId, createdById: actor.userId } });
    await audit(tx, companyId, actor, { action: id ? "recurring.update" : "recurring.create", entityType: "RecurringTemplate", entityId: t.id, summary: `${id ? "Updated" : "Set up"} recurring ${input.kind.toLowerCase()} "${t.name}"`, after: t });
    return t;
  });
}

export async function setRecurringActive(companyId: string, actor: Actor, id: string, isActive: boolean) {
  return db.$transaction(async (tx) => {
    const t = await tx.recurringTemplate.findFirst({ where: { id, companyId } });
    if (!t) throw new LedgerError("Recurring template not found.");
    await tx.recurringTemplate.update({ where: { id }, data: { isActive, lastError: null } });
    await audit(tx, companyId, actor, { action: isActive ? "recurring.resume" : "recurring.pause", entityType: "RecurringTemplate", entityId: id, summary: `${isActive ? "Resumed" : "Paused"} recurring "${t.name}"` });
  });
}

export async function deleteRecurring(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.recurringTemplate.findFirst({ where: { id, companyId } });
    if (!t) throw new LedgerError("Recurring template not found.");
    await tx.recurringTemplate.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "recurring.delete", entityType: "RecurringTemplate", entityId: id, summary: `Deleted recurring "${t.name}" (what it already created stays)`, before: t });
  });
}

// ---------------------------------------------------------------- running

const MAX_CATCH_UP = 24;

/** Who a template acts as: its creator, while they can still post in this company. */
async function actorFor(companyId: string, userId: string): Promise<Actor | null> {
  const m = await db.membership.findUnique({ where: { userId_companyId: { userId, companyId } }, include: { user: true } });
  if (!m || !can(m.role, "ledger.post")) return null;
  return { userId, userName: m.user.name };
}

/** Create one occurrence of a template, dated `date`, in its own transaction. */
async function createOccurrence(companyId: string, actor: Actor, t: { id: string; kind: RecurringKind; payload: Prisma.JsonValue; name: string }, date: Date) {
  const p = parsePayload(t.kind, t.payload);
  const days = (n: number | null) => (n == null ? null : new Date(date.getTime() + n * 86_400_000));
  return db.$transaction(async (tx) => {
    if (t.kind === "INVOICE") {
      const x = p as InvoicePayload;
      return (await createInvoiceTx(tx, companyId, actor, {
        customerId: x.customerId, date, dueDate: days(x.termsDays), memo: x.memo || null, classId: x.classId || null, locationId: x.locationId || null, recurringId: t.id,
        lines: x.lines.map((l) => ({ itemId: l.itemId || null, accountId: l.accountId || null, description: l.description, quantity: BigInt(l.quantity), unitPrice: BigInt(l.unitPrice), taxRateId: l.taxRateId || null })),
      })).id;
    }
    if (t.kind === "BILL") {
      const x = p as BillPayload;
      return (await createBillTx(tx, companyId, actor, {
        vendorId: x.vendorId, date, dueDate: days(x.termsDays), billNumber: x.billNumber || null, memo: x.memo || null, classId: x.classId || null, locationId: x.locationId || null, recurringId: t.id,
        lines: x.lines.map((l) => ({ accountId: l.accountId, amount: BigInt(l.amount), description: l.description })),
      })).id;
    }
    const x = p as JournalPayload;
    return (await postEntryTx(tx, companyId, actor, {
      date, memo: x.memo || `Recurring: ${t.name}`, reference: x.reference || null,
      lines: x.lines.map((l) => ({ accountId: l.accountId, debit: BigInt(l.debit), credit: BigInt(l.credit), description: l.description || null, classId: l.classId || null, locationId: l.locationId || null })),
    })).id;
  });
}

export interface RunResult { created: number; failed: { name: string; error: string }[] }

/** Create everything due on or before `today`, for one company or (from the scheduler) all of them. */
export async function runDue(today: Date, companyId?: string): Promise<RunResult> {
  const t0 = toLedgerDate(today);
  const due = await db.recurringTemplate.findMany({ where: { isActive: true, nextDate: { lte: t0 }, ...(companyId ? { companyId } : {}) }, orderBy: { nextDate: "asc" } });
  const result: RunResult = { created: 0, failed: [] };
  for (const t of due) {
    const actor = await actorFor(t.companyId, t.createdById);
    if (!actor) {
      await db.recurringTemplate.update({ where: { id: t.id }, data: { isActive: false, lastError: "Paused: the person who set this up can no longer post in this company. Resume it to take it over." } });
      result.failed.push({ name: t.name, error: "creator can no longer post" });
      continue;
    }
    let next = t.nextDate, remaining = t.remaining, runs = 0;
    const anchor = (t.payload as { anchorDay?: number }).anchorDay ?? next.getUTCDate();
    while (next <= t0 && runs < MAX_CATCH_UP && (remaining == null || remaining > 0) && (!t.endDate || next <= t.endDate)) {
      try {
        await createOccurrence(t.companyId, actor, t, next);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await db.recurringTemplate.update({ where: { id: t.id }, data: { isActive: false, lastError: `Paused on ${next.toISOString().slice(0, 10)}: ${msg}` } });
        result.failed.push({ name: t.name, error: msg });
        break;
      }
      runs++; result.created++;
      next = advance(next, t.every, t.unit, anchor);
      if (remaining != null) remaining--;
      // Save progress after each one, so a later failure never repeats an occurrence.
      const finished = (remaining != null && remaining <= 0) || (!!t.endDate && next > t.endDate);
      await db.recurringTemplate.update({ where: { id: t.id }, data: { nextDate: next, remaining, runCount: { increment: 1 }, lastRunAt: new Date(), isActive: !finished } });
      if (finished) break;
    }
  }
  return result;
}

/** Scheduler entry point: recurring templates for everyone, then automatic late fees. */
export async function runScheduled(today = new Date()) {
  const recurring = await runDue(today);
  let lateFees = 0;
  for (const c of await db.company.findMany({ where: { lateFeeAuto: true, lateFeeType: { not: null } }, select: { id: true } })) {
    const owner = await db.membership.findFirst({ where: { companyId: c.id, role: "OWNER" }, include: { user: true }, orderBy: { createdAt: "asc" } });
    if (!owner) continue;
    try {
      const ids = (await lateFeeCandidates(c.id, today)).map((x) => x.id);
      if (ids.length) lateFees += (await chargeLateFees(c.id, { userId: owner.userId, userName: owner.user.name }, ids, today)).length;
    } catch (e) {
      recurring.failed.push({ name: "Late fees", error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { ...recurring, lateFees };
}
