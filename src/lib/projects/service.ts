// Projects, time tracking and billing time to customers.
import type { ProjectStatus } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { createInvoiceTx } from "../documents/service";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { lineAmount } from "../documents/calc";
import { formatAmount } from "../money";
import { formatDate } from "../dates";
import { employeeName } from "../payroll/calc";

/** Minutes → thousandths of an hour, for invoice quantities. */
export function minutesToMilliHours(minutes: number): bigint {
  return (BigInt(minutes) * 1000n + 30n) / 60n;
}

/** What a time entry bills for: hours (to a thousandth) × rate, as on the invoice line. */
export function timeAmount(minutes: number, rate: bigint): bigint {
  return lineAmount(minutesToMilliHours(minutes), rate);
}

/** "1:30", "1.5", "90m" or "2h" → minutes. */
export function parseDuration(input: string): number {
  const raw = input.trim().toLowerCase().replace(/\s+/g, "");
  let minutes: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(raw))) minutes = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = /^(\d+)m(in)?$/.exec(raw))) minutes = Number(m[1]);
  else if ((m = /^(\d+(?:\.\d+)?)h?$/.exec(raw))) minutes = Math.round(Number(m[1]) * 60);
  if (minutes === null) throw new LedgerError(`"${input}" isn't a time. Use hours like 1.5 or 1:30.`);
  if (minutes <= 0 || minutes > 1440) throw new LedgerError("Time must be more than zero and at most 24 hours.");
  return minutes;
}

export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- projects

export interface ProjectInput {
  name: string;
  customerId?: string | null;
  status?: ProjectStatus;
  hourlyRate?: bigint | null;
  budget?: bigint | null;
  notes?: string | null;
}

export async function saveProject(companyId: string, actor: Actor, input: ProjectInput, id?: string) {
  return db.$transaction(async (tx) => {
    const name = input.name.trim();
    if (!name) throw new LedgerError("Give the project a name.");
    const clash = await tx.project.findFirst({ where: { companyId, name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a project called "${name}".`);
    if (input.customerId && !(await tx.customer.findFirst({ where: { id: input.customerId, companyId } }))) throw new LedgerError("That customer doesn't exist.");
    const data = { name, customerId: input.customerId || null, status: input.status ?? "ACTIVE", hourlyRate: input.hourlyRate ?? null, budget: input.budget ?? null, notes: input.notes || null };
    if (!id) {
      const p = await tx.project.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "project.create", entityType: "Project", entityId: p.id, summary: `Added project ${name}`, after: p });
      return p;
    }
    const before = await tx.project.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Project not found.");
    const p = await tx.project.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "project.update", entityType: "Project", entityId: id, summary: `Changed project ${name}`, before, after: p });
    return p;
  });
}

// ---------------------------------------------------------------- time

export interface TimeInput {
  date: Date;
  minutes: number;
  employeeId?: string | null; // otherwise the time is the signed-in person's
  customerId?: string | null;
  projectId?: string | null;
  itemId?: string | null;
  description?: string | null;
  billable?: boolean;
  rate?: bigint | null; // per hour; defaults to the project's rate, then the service's price
}

export async function logTime(companyId: string, actor: Actor, input: TimeInput, id?: string) {
  if (!Number.isInteger(input.minutes) || input.minutes <= 0 || input.minutes > 1440) throw new LedgerError("Time must be more than zero and at most 24 hours.");
  return db.$transaction(async (tx) => {
    const employee = input.employeeId ? await tx.employee.findFirst({ where: { id: input.employeeId, companyId } }) : null;
    if (input.employeeId && !employee) throw new LedgerError("That employee doesn't exist.");
    const project = input.projectId ? await tx.project.findFirst({ where: { id: input.projectId, companyId } }) : null;
    if (input.projectId && !project) throw new LedgerError("That project doesn't exist.");
    const customerId = input.customerId || project?.customerId || null;
    if (customerId && !(await tx.customer.findFirst({ where: { id: customerId, companyId } }))) throw new LedgerError("That customer doesn't exist.");
    if (project?.customerId && customerId !== project.customerId) throw new LedgerError(`${project.name} is for a different customer.`);
    const item = input.itemId ? await tx.item.findFirst({ where: { id: input.itemId, companyId } }) : null;
    if (input.itemId && !item) throw new LedgerError("That service doesn't exist.");
    const billable = !!input.billable;
    if (billable && !customerId) throw new LedgerError("Billable time needs a customer (or a project with one).");
    const rate = billable ? input.rate ?? project?.hourlyRate ?? item?.salesPrice ?? null : input.rate ?? null;
    if (billable && rate === null) throw new LedgerError("Enter a billing rate for billable time.");
    const data = {
      date: toLedgerDate(input.date),
      minutes: input.minutes,
      personName: employee ? employeeName(employee) : actor.userName,
      userId: actor.userId,
      employeeId: employee?.id ?? null,
      customerId,
      projectId: project?.id ?? null,
      itemId: item?.id ?? null,
      description: input.description?.trim() || null,
      billable,
      rate,
    };
    if (!id) {
      const t = await tx.timeEntry.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "time.create", entityType: "TimeEntry", entityId: t.id, summary: `Logged ${formatDuration(t.minutes)} for ${t.personName}${project ? ` on ${project.name}` : ""}`, after: t });
      return t;
    }
    const before = await tx.timeEntry.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Time entry not found.");
    if (before.invoiceId) throw new LedgerError("This time is on an invoice. Void the invoice to change it.");
    const t = await tx.timeEntry.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "time.update", entityType: "TimeEntry", entityId: id, summary: `Changed time for ${t.personName} on ${formatDate(t.date)}`, before, after: t });
    return t;
  });
}

export async function deleteTime(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.timeEntry.findFirst({ where: { id, companyId } });
    if (!t) throw new LedgerError("Time entry not found.");
    if (t.invoiceId) throw new LedgerError("This time is on an invoice. Void the invoice to remove it.");
    await tx.timeEntry.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "time.delete", entityType: "TimeEntry", entityId: id, summary: `Deleted ${formatDuration(t.minutes)} for ${t.personName} on ${formatDate(t.date)}`, before: t });
  });
}

export async function unbilledTime(companyId: string, customerId?: string) {
  return db.timeEntry.findMany({
    where: { companyId, billable: true, invoiceId: null, customerId: customerId ?? { not: null } },
    include: { customer: true, project: true, item: true },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
}

export interface BillTimeInput {
  customerId: string;
  entryIds: string[];
  date: Date;
  dueDate?: Date | null;
  incomeAccountId?: string | null; // for entries with no service; defaults to the first service income account
  memo?: string | null;
}

/** Turn unbilled billable time into an invoice: one line per entry, quantity in hours. */
export async function invoiceTime(companyId: string, actor: Actor, input: BillTimeInput) {
  if (input.entryIds.length === 0) throw new LedgerError("Choose the time to bill.");
  return db.$transaction(async (tx: Tx) => {
    const entries = await tx.timeEntry.findMany({
      where: { companyId, id: { in: input.entryIds } },
      include: { project: true, item: true },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });
    if (entries.length !== new Set(input.entryIds).size) throw new LedgerError("Some of that time doesn't exist.");
    for (const e of entries) {
      if (!e.billable) throw new LedgerError("Only billable time can be invoiced.");
      if (e.invoiceId) throw new LedgerError("Some of that time is already on an invoice.");
      if (e.customerId !== input.customerId) throw new LedgerError("All the time must be for the same customer.");
      if (e.rate === null) throw new LedgerError("Some of that time has no billing rate.");
    }
    let fallback = input.incomeAccountId || null;
    if (!fallback && entries.some((e) => !e.item)) {
      const service = await tx.account.findFirst({ where: { companyId, type: "INCOME", isActive: true, detailType: "Service income" }, orderBy: { code: "asc" } });
      const any = service ?? (await tx.account.findFirst({ where: { companyId, type: "INCOME", isActive: true }, orderBy: { code: "asc" } }));
      fallback = any?.id ?? null;
    }
    const projects = new Set(entries.map((e) => e.projectId));
    const invoice = await createInvoiceTx(tx, companyId, actor, {
      customerId: input.customerId,
      date: input.date,
      dueDate: input.dueDate ?? null,
      memo: input.memo ?? null,
      projectId: projects.size === 1 ? [...projects][0] : null,
      lines: entries.map((e) => ({
        itemId: e.itemId,
        accountId: e.item ? null : fallback,
        description: [formatDate(e.date), e.personName, e.project?.name, e.description].filter(Boolean).join(" · "),
        quantity: minutesToMilliHours(e.minutes),
        unitPrice: e.rate!,
      })),
    });
    await tx.timeEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) } }, data: { invoiceId: invoice.id } });
    return invoice;
  });
}

// ---------------------------------------------------------------- profitability

export interface ProjectFigures {
  id: string;
  name: string;
  customer: string | null;
  status: ProjectStatus;
  budget: bigint | null;
  income: bigint; // invoiced, before tax
  costs: bigint; // bills and expenses
  minutes: number;
  laborCost: bigint; // estimated from employees' pay rates
  unbilled: bigint; // billable time not yet invoiced
  profit: bigint;
}

/** Hourly cost of an employee: their hourly rate, or yearly salary over 2,080 hours. */
function hourlyCost(e: { payType: string; payRate: bigint }): bigint {
  return e.payType === "HOURLY" ? e.payRate : (e.payRate + 1040n) / 2080n;
}

export async function projectFigures(companyId: string, projectId?: string): Promise<ProjectFigures[]> {
  const projects = await db.project.findMany({
    where: { companyId, ...(projectId ? { id: projectId } : {}) },
    include: {
      customer: true,
      invoices: { where: { status: "POSTED" }, select: { subtotal: true } },
      bills: { where: { status: "POSTED" }, select: { total: true } },
      expenses: { where: { status: "POSTED" }, select: { total: true } },
      timeEntries: { include: { employee: true } },
    },
    orderBy: [{ status: "asc" }, { name: "asc" }],
  });
  return projects.map((p) => {
    const income = p.invoices.reduce((s, i) => s + i.subtotal, 0n);
    const costs = p.bills.reduce((s, b) => s + b.total, 0n) + p.expenses.reduce((s, e) => s + e.total, 0n);
    let minutes = 0, laborCost = 0n, unbilled = 0n;
    for (const t of p.timeEntries) {
      minutes += t.minutes;
      if (t.employee) laborCost += (hourlyCost(t.employee) * BigInt(t.minutes) + 30n) / 60n;
      if (t.billable && !t.invoiceId && t.rate !== null) unbilled += timeAmount(t.minutes, t.rate);
    }
    return { id: p.id, name: p.name, customer: p.customer?.displayName ?? null, status: p.status, budget: p.budget, income, costs, minutes, laborCost, unbilled, profit: income - costs - laborCost };
  });
}

export function money(minor: bigint, currency: string) {
  return formatAmount(minor, currency, { symbol: true });
}
