// Payroll: employees, tax and deduction rates, pay runs and paying what payroll owes.
// A pay run posts exactly one journal entry in the same transaction; voiding reverses it.
import type { Account, PayFrequency, PayrollItemKind, PayType } from "@prisma/client";
import { db, type Tx } from "../db";
import { audit, toJson, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { formatAmount } from "../money";
import { formatDate } from "../dates";
import {
  computeStub,
  employeeName,
  grossPay,
  payRunEntryLines,
  sumStubs,
  type PayrollItemRule,
  type StubTotals,
} from "./calc";

export const PAY_FROM_DETAIL_TYPES = ["Bank", "Cash"];

async function currencyOf(tx: Tx, companyId: string) {
  return (await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { currency: true } })).currency;
}

async function account(tx: Tx, companyId: string, id: string, what: string): Promise<Account> {
  const a = await tx.account.findFirst({ where: { id, companyId } });
  if (!a) throw new LedgerError(`Choose ${what}.`);
  if (!a.isActive) throw new LedgerError(`${a.name} is inactive.`);
  return a;
}

async function payFromAccount(tx: Tx, companyId: string, id: string) {
  const a = await account(tx, companyId, id, "the account pay comes out of");
  if (a.type !== "ASSET" || !PAY_FROM_DETAIL_TYPES.includes(a.detailType)) {
    throw new LedgerError(`${a.name} isn't a bank or cash account.`);
  }
  return a;
}

// ---------------------------------------------------------------- setup

export interface PayrollSetupInput {
  frequency: PayFrequency;
  wagesAccountId: string;
  employerTaxAccountId?: string | null; // created as "Payroll taxes" if not given
  liabilityAccountId: string;
  defaultPayFromId: string;
}

export async function savePayrollSettings(companyId: string, actor: Actor, input: PayrollSetupInput) {
  return db.$transaction(async (tx) => {
    const wages = await account(tx, companyId, input.wagesAccountId, "a wages account");
    if (wages.type !== "EXPENSE") throw new LedgerError(`${wages.name} isn't an expense account.`);
    const liability = await account(tx, companyId, input.liabilityAccountId, "a payroll liabilities account");
    if (liability.type !== "LIABILITY") throw new LedgerError(`${liability.name} isn't a liability account.`);
    await payFromAccount(tx, companyId, input.defaultPayFromId);
    let employerTaxId = input.employerTaxAccountId || null;
    if (employerTaxId) {
      const a = await account(tx, companyId, employerTaxId, "an employer taxes account");
      if (a.type !== "EXPENSE") throw new LedgerError(`${a.name} isn't an expense account.`);
    } else {
      const existing = await tx.account.findFirst({ where: { companyId, type: "EXPENSE", name: "Payroll taxes" } });
      employerTaxId = existing?.id ?? null;
      if (!employerTaxId) {
        let code = 6910;
        while (await tx.account.findFirst({ where: { companyId, code: String(code) } })) code++;
        const a = await tx.account.create({ data: { companyId, code: String(code), name: "Payroll taxes", type: "EXPENSE", detailType: "Payroll expenses" } });
        employerTaxId = a.id;
      }
    }
    const before = await tx.payrollSettings.findUnique({ where: { companyId } });
    const data = {
      frequency: input.frequency,
      wagesAccountId: wages.id,
      employerTaxAccountId: employerTaxId,
      liabilityAccountId: liability.id,
      defaultPayFromId: input.defaultPayFromId,
    };
    const after = await tx.payrollSettings.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    await audit(tx, companyId, actor, { action: before ? "payroll.settings" : "payroll.setup", entityType: "PayrollSettings", entityId: companyId, summary: before ? "Changed payroll settings" : "Set up payroll", before: before ?? undefined, after });
    return after;
  });
}

export async function payrollSettings(companyId: string) {
  return db.payrollSettings.findUnique({ where: { companyId } });
}

async function requireSettings(tx: Tx, companyId: string) {
  const s = await tx.payrollSettings.findUnique({ where: { companyId } });
  if (!s) throw new LedgerError("Set up payroll first.");
  return s;
}

// ---------------------------------------------------------------- payroll items

export interface PayrollItemInput {
  name: string;
  kind: PayrollItemKind;
  rateBps: number;
  annualWageCap?: bigint | null;
  isActive?: boolean;
}

export async function savePayrollItem(companyId: string, actor: Actor, input: PayrollItemInput, id?: string) {
  if (input.rateBps < 0 || input.rateBps > 10000) throw new LedgerError("The rate must be between 0% and 100%.");
  if (input.annualWageCap != null && input.annualWageCap <= 0n) throw new LedgerError("The yearly wage cap must be more than zero, or left empty.");
  return db.$transaction(async (tx) => {
    const name = input.name.trim();
    if (!name) throw new LedgerError("Give the tax or deduction a name.");
    const clash = await tx.payrollItem.findFirst({ where: { companyId, name, NOT: id ? { id } : undefined } });
    if (clash) throw new LedgerError(`There's already a payroll item called "${name}".`);
    const data = { name, kind: input.kind, rateBps: input.rateBps, annualWageCap: input.annualWageCap ?? null, isActive: input.isActive ?? true };
    if (!id) {
      const it = await tx.payrollItem.create({ data: { ...data, companyId } });
      await audit(tx, companyId, actor, { action: "payroll.item.create", entityType: "PayrollItem", entityId: it.id, summary: `Added payroll item ${name}`, after: it });
      return it;
    }
    const before = await tx.payrollItem.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Payroll item not found.");
    const it = await tx.payrollItem.update({ where: { id }, data });
    await audit(tx, companyId, actor, { action: "payroll.item.update", entityType: "PayrollItem", entityId: id, summary: `Changed payroll item ${name}`, before, after: it });
    return it;
  });
}

// ---------------------------------------------------------------- employees

export interface EmployeeInput {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  jobTitle?: string | null;
  payType: PayType;
  payRate: bigint;
  defaultHours?: bigint | null;
  startDate: Date;
  isActive?: boolean;
}

export async function saveEmployee(companyId: string, actor: Actor, input: EmployeeInput, id?: string) {
  if (!input.firstName.trim() || !input.lastName.trim()) throw new LedgerError("Enter the employee's first and last name.");
  if (input.payRate <= 0n) throw new LedgerError(input.payType === "SALARY" ? "Enter a yearly salary." : "Enter an hourly rate.");
  const data = {
    ...input,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    defaultHours: input.payType === "HOURLY" ? input.defaultHours ?? null : null,
    startDate: toLedgerDate(input.startDate),
  };
  return db.$transaction(async (tx) => {
    if (!id) {
      const e = await tx.employee.create({ data: { ...data, companyId } });
      // Pay is private: the audit log records who changed it, not the figures.
      await audit(tx, companyId, actor, { action: "employee.create", entityType: "Employee", entityId: e.id, summary: `Added employee ${employeeName(e)}`, after: { id: e.id, name: employeeName(e), payType: e.payType } });
      return e;
    }
    const before = await tx.employee.findFirst({ where: { id, companyId } });
    if (!before) throw new LedgerError("Employee not found.");
    const e = await tx.employee.update({ where: { id }, data });
    const payChanged = before.payRate !== e.payRate || before.payType !== e.payType;
    await audit(tx, companyId, actor, { action: "employee.update", entityType: "Employee", entityId: id, summary: `Changed employee ${employeeName(e)}${payChanged ? " (pay changed)" : ""}`, before: { name: employeeName(before), isActive: before.isActive }, after: { name: employeeName(e), isActive: e.isActive } });
    return e;
  });
}

// ---------------------------------------------------------------- pay runs

export interface PayRunLineInput {
  employeeId: string;
  hours?: bigint | null; // thousandths; hourly staff only
}

export interface PayRunInput {
  periodStart: Date;
  periodEnd: Date;
  payDate: Date;
  payFromAccountId?: string | null;
  lines: PayRunLineInput[];
}

export interface StubPreview extends StubTotals {
  employeeId: string;
  name: string;
  payType: PayType;
  hours: bigint | null;
  rate: bigint;
}

/** Gross pay already paid to each employee in the calendar year of `payDate`, before it. */
async function ytdGross(tx: Tx, companyId: string, employeeIds: string[], payDate: Date) {
  const yearStart = new Date(Date.UTC(payDate.getUTCFullYear(), 0, 1));
  const rows = await tx.payStub.groupBy({
    by: ["employeeId"],
    where: { employeeId: { in: employeeIds }, payRun: { companyId, status: "POSTED", payDate: { gte: yearStart, lte: toLedgerDate(payDate) } } },
    _sum: { gross: true },
  });
  return new Map(rows.map((r) => [r.employeeId, r._sum.gross ?? 0n]));
}

async function calculate(tx: Tx, companyId: string, input: PayRunInput): Promise<StubPreview[]> {
  const settings = await requireSettings(tx, companyId);
  if (toLedgerDate(input.periodEnd) < toLedgerDate(input.periodStart)) throw new LedgerError("The pay period ends before it starts.");
  if (input.lines.length === 0) throw new LedgerError("Choose at least one employee to pay.");
  const ids = input.lines.map((l) => l.employeeId);
  if (new Set(ids).size !== ids.length) throw new LedgerError("Each employee can only be paid once in a pay run.");
  const employees = await tx.employee.findMany({ where: { companyId, id: { in: ids } } });
  const byId = new Map(employees.map((e) => [e.id, e]));
  const items: PayrollItemRule[] = await tx.payrollItem.findMany({ where: { companyId, isActive: true }, orderBy: [{ kind: "asc" }, { name: "asc" }] });
  const ytd = await ytdGross(tx, companyId, ids, input.payDate);
  return input.lines.map((l) => {
    const e = byId.get(l.employeeId);
    if (!e) throw new LedgerError("That employee doesn't exist.");
    if (!e.isActive) throw new LedgerError(`${employeeName(e)} is inactive.`);
    const hours = e.payType === "HOURLY" ? l.hours ?? e.defaultHours ?? null : null;
    if (e.payType === "HOURLY" && hours === null) throw new LedgerError(`Enter the hours ${employeeName(e)} worked.`);
    const gross = grossPay(e.payType, e.payRate, settings.frequency, hours);
    const stub = computeStub(gross, items, ytd.get(e.id) ?? 0n);
    return { ...stub, employeeId: e.id, name: employeeName(e), payType: e.payType, hours, rate: e.payRate };
  });
}

/** Work out a pay run without saving anything. */
export async function previewPayRun(companyId: string, input: PayRunInput) {
  return db.$transaction(async (tx) => {
    const stubs = await calculate(tx, companyId, input);
    return { stubs, totals: sumStubs(stubs) };
  });
}

export async function runPayroll(companyId: string, actor: Actor, input: PayRunInput) {
  return db.$transaction(async (tx) => {
    const settings = await requireSettings(tx, companyId);
    const currency = await currencyOf(tx, companyId);
    const payFrom = await payFromAccount(tx, companyId, input.payFromAccountId || settings.defaultPayFromId);
    const stubs = await calculate(tx, companyId, input);
    const totals = sumStubs(stubs);
    if (totals.gross === 0n) throw new LedgerError("There's nothing to pay in this pay run.");
    const updated = await tx.payrollSettings.update({ where: { companyId }, data: { nextPayRunNumber: { increment: 1 } }, select: { nextPayRunNumber: true } });
    const number = updated.nextPayRunNumber - 1;
    const label = `Pay run ${number} · ${formatDate(input.periodStart)} to ${formatDate(input.periodEnd)}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.payDate,
      memo: label,
      reference: `PAY-${number}`,
      source: "payroll",
      lines: payRunEntryLines(
        { wages: settings.wagesAccountId, employerTax: settings.employerTaxAccountId, liability: settings.liabilityAccountId, payFrom: payFrom.id },
        totals,
        `pay run ${number}`,
      ),
    });
    const run = await tx.payRun.create({
      data: {
        companyId,
        number,
        periodStart: toLedgerDate(input.periodStart),
        periodEnd: toLedgerDate(input.periodEnd),
        payDate: toLedgerDate(input.payDate),
        payFromAccountId: payFrom.id,
        ...totals,
        journalEntryId: entry.id,
        createdById: actor.userId,
        stubs: {
          create: stubs.map((s) => ({
            employeeId: s.employeeId,
            payType: s.payType,
            hours: s.hours,
            rate: s.rate,
            gross: s.gross,
            employeeTaxes: s.employeeTaxes,
            deductions: s.deductions,
            employerTaxes: s.employerTaxes,
            net: s.net,
            items: toJson(s.items),
          })),
        },
      },
    });
    await audit(tx, companyId, actor, {
      action: "payrun.create",
      entityType: "PayRun",
      entityId: run.id,
      summary: `Ran payroll ${number} for ${stubs.length} ${stubs.length === 1 ? "employee" : "employees"}, ${formatAmount(totals.gross, currency, { symbol: true })} gross`,
      after: { id: run.id, number, payDate: run.payDate, employees: stubs.length, gross: totals.gross, net: totals.net },
    });
    return run;
  });
}

export async function voidPayRun(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const run = await tx.payRun.findFirst({ where: { id, companyId } });
    if (!run) throw new LedgerError("Pay run not found.");
    if (run.status === "VOID") throw new LedgerError("This pay run is already void.");
    await reverseEntryTx(tx, companyId, actor, run.journalEntryId, { memo: `Void of pay run ${run.number}` });
    const after = await tx.payRun.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "payrun.void", entityType: "PayRun", entityId: id, summary: `Voided pay run ${run.number}`, before: { status: run.status }, after: { status: after.status } });
    return after;
  });
}

// ---------------------------------------------------------------- what payroll owes

/** Balance of the payroll liabilities account: withheld and employer taxes not yet paid over. */
export async function payrollOwed(companyId: string) {
  const s = await db.payrollSettings.findUnique({ where: { companyId } });
  if (!s) return 0n;
  const sums = await db.journalLine.aggregate({ where: { accountId: s.liabilityAccountId, entry: { companyId } }, _sum: { debit: true, credit: true } });
  return (sums._sum.credit ?? 0n) - (sums._sum.debit ?? 0n);
}

export interface LiabilityPaymentInput {
  date: Date;
  amount: bigint;
  payFromAccountId: string;
  payee?: string | null;
  memo?: string | null;
}

export async function payPayrollLiabilities(companyId: string, actor: Actor, input: LiabilityPaymentInput) {
  if (input.amount <= 0n) throw new LedgerError("Enter an amount to pay.");
  return db.$transaction(async (tx) => {
    const settings = await requireSettings(tx, companyId);
    const currency = await currencyOf(tx, companyId);
    const from = await payFromAccount(tx, companyId, input.payFromAccountId);
    const label = `Payroll taxes paid${input.payee ? ` · ${input.payee}` : ""}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date,
      memo: input.memo || label,
      source: "payroll",
      lines: [
        { accountId: settings.liabilityAccountId, debit: input.amount, credit: 0n, description: label },
        { accountId: from.id, debit: 0n, credit: input.amount, description: label },
      ],
    });
    const p = await tx.payrollLiabilityPayment.create({
      data: { companyId, date: toLedgerDate(input.date), amount: input.amount, payFromAccountId: from.id, payee: input.payee || null, memo: input.memo || null, journalEntryId: entry.id, createdById: actor.userId },
    });
    await audit(tx, companyId, actor, { action: "payroll.liability.pay", entityType: "PayrollLiabilityPayment", entityId: p.id, summary: `Paid ${formatAmount(input.amount, currency, { symbol: true })} of payroll liabilities${input.payee ? ` to ${input.payee}` : ""}`, after: p });
    return p;
  });
}

export async function voidLiabilityPayment(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payrollLiabilityPayment.findFirst({ where: { id, companyId } });
    if (!p) throw new LedgerError("Payment not found.");
    if (p.status === "VOID") throw new LedgerError("This payment is already void.");
    await reverseEntryTx(tx, companyId, actor, p.journalEntryId, { memo: "Void of payroll liability payment" });
    const after = await tx.payrollLiabilityPayment.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "payroll.liability.void", entityType: "PayrollLiabilityPayment", entityId: id, summary: "Voided a payroll liability payment", before: { status: p.status }, after: { status: after.status } });
    return after;
  });
}

/** Year-to-date totals per employee, for the payroll summary. */
export async function payrollSummary(companyId: string, from: Date, to: Date) {
  const stubs = await db.payStub.findMany({
    where: { payRun: { companyId, status: "POSTED", payDate: { gte: toLedgerDate(from), lte: toLedgerDate(to) } } },
    include: { employee: true },
  });
  const by = new Map<string, { name: string; gross: bigint; employeeTaxes: bigint; deductions: bigint; employerTaxes: bigint; net: bigint; runs: number }>();
  for (const s of stubs) {
    const row = by.get(s.employeeId) ?? { name: employeeName(s.employee), gross: 0n, employeeTaxes: 0n, deductions: 0n, employerTaxes: 0n, net: 0n, runs: 0 };
    row.gross += s.gross;
    row.employeeTaxes += s.employeeTaxes;
    row.deductions += s.deductions;
    row.employerTaxes += s.employerTaxes;
    row.net += s.net;
    row.runs += 1;
    by.set(s.employeeId, row);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
