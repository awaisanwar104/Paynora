"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { PayFrequency, PayrollItemKind, PayType } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import { LedgerError } from "@/lib/ledger/validate";
import { amountOf, quantityOf, readPayload, requireDate } from "@/lib/documents/forms";
import { parseRate, formatQuantity } from "@/lib/documents/calc";
import { formatAmount } from "@/lib/money";
import {
  payPayrollLiabilities,
  previewPayRun,
  runPayroll,
  saveEmployee,
  savePayrollItem,
  savePayrollSettings,
  voidLiabilityPayment,
  voidPayRun,
} from "@/lib/payroll/service";

const FREQ = ["WEEKLY", "BIWEEKLY", "SEMIMONTHLY", "MONTHLY"];
const KINDS = ["EMPLOYEE_TAX", "EMPLOYER_TAX", "DEDUCTION"];
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export const saveSettingsAction = keepValues(async function saveSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("payroll.manage");
  const frequency = str(form, "frequency");
  if (!FREQ.includes(frequency)) return { error: "Choose how often you pay." };
  const first = !form.has("existing");
  try {
    await savePayrollSettings(ctx.company.id, ctx.actor, {
      frequency: frequency as PayFrequency,
      wagesAccountId: str(form, "wagesAccountId"),
      employerTaxAccountId: str(form, "employerTaxAccountId") || null,
      liabilityAccountId: str(form, "liabilityAccountId"),
      defaultPayFromId: str(form, "defaultPayFromId"),
    });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll");
  if (first) redirect("/payroll/employees/new?setup=1");
  return { ok: "Payroll settings saved." };
});

export const saveEmployeeAction = keepValues(async function saveEmployeeAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("payroll.manage");
  const cur = ctx.company.currency;
  const id = str(form, "id") || undefined;
  let savedId: string;
  try {
    const payType = str(form, "payType") === "HOURLY" ? "HOURLY" : "SALARY";
    const hours = str(form, "defaultHours");
    savedId = (await saveEmployee(ctx.company.id, ctx.actor, {
      firstName: str(form, "firstName"),
      lastName: str(form, "lastName"),
      email: str(form, "email") || null,
      phone: str(form, "phone") || null,
      address: str(form, "address") || null,
      jobTitle: str(form, "jobTitle") || null,
      payType: payType as PayType,
      payRate: amountOf(str(form, "payRate"), cur, payType === "SALARY" ? "Yearly salary" : "Hourly rate"),
      defaultHours: payType === "HOURLY" && hours ? quantityOf(hours, "Usual hours") : null,
      startDate: requireDate(str(form, "startDate"), "start date"),
      ...(id ? { isActive: form.get("isActive") === "1" } : {}),
    }, id)).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll/employees");
  if (id) return { ok: "Employee saved." };
  redirect(`/payroll/employees/${savedId}?created=1`);
});

export const saveItemAction = keepValues(async function saveItemAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("payroll.manage");
  const id = str(form, "id") || undefined;
  const kind = str(form, "kind");
  if (!KINDS.includes(kind)) return { error: "Choose what kind of item this is." };
  try {
    const cap = str(form, "annualWageCap");
    await savePayrollItem(ctx.company.id, ctx.actor, {
      name: str(form, "name"),
      kind: kind as PayrollItemKind,
      rateBps: parseRate(str(form, "rate")),
      annualWageCap: cap ? amountOf(cap, ctx.company.currency, "Yearly wage cap") : null,
      isActive: id ? form.get("isActive") === "1" : true,
    }, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll/items");
  if (id) redirect("/payroll/items?saved=1");
  return { ok: "Added. It applies from the next pay run." };
});

const runPayload = z.object({
  periodStart: z.string(),
  periodEnd: z.string(),
  payDate: z.string(),
  payFromAccountId: z.string().default(""),
  lines: z.array(z.object({ employeeId: z.string(), include: z.boolean(), hours: z.string().default("") })).max(500),
});

export type PreviewState = (NonNullable<FormState> & {
  previewedFor?: string;
  preview?: { rows: { employeeId: string; name: string; hours: string | null; gross: string; taxes: string; deductions: string; employer: string; net: string }[]; totals: Record<string, string> };
}) | undefined;

export async function payRunAction(_: PreviewState, form: FormData): Promise<PreviewState> {
  const ctx = await requirePermission("payroll.manage");
  const cur = ctx.company.currency;
  const m = (v: bigint) => formatAmount(v, cur, { symbol: true });
  let id: string;
  try {
    const op = String(form.get("op"));
    if (op !== "preview" && op !== "run") throw new LedgerError("Something went wrong reading the form. Reload and try again.");
    const p = readPayload(form, runPayload);
    const input = {
      periodStart: requireDate(p.periodStart, "period start"),
      periodEnd: requireDate(p.periodEnd, "period end"),
      payDate: requireDate(p.payDate, "pay date"),
      payFromAccountId: p.payFromAccountId || null,
      lines: p.lines.filter((l) => l.include).map((l) => ({ employeeId: l.employeeId, hours: l.hours.trim() ? quantityOf(l.hours, "Hours") : null })),
    };
    if (input.lines.length === 0) throw new LedgerError("Tick at least one employee to pay.");
    if (op === "preview") {
      const r = await previewPayRun(ctx.company.id, input);
      return {
        previewedFor: String(form.get("payload")),
        preview: {
          rows: r.stubs.map((s) => ({ employeeId: s.employeeId, name: s.name, hours: s.hours === null ? null : formatQuantity(s.hours), gross: m(s.gross), taxes: m(s.employeeTaxes), deductions: m(s.deductions), employer: m(s.employerTaxes), net: m(s.net) })),
          totals: { gross: m(r.totals.gross), taxes: m(r.totals.employeeTaxes), deductions: m(r.totals.deductions), employer: m(r.totals.employerTaxes), net: m(r.totals.net), cost: m(r.totals.gross + r.totals.employerTaxes) },
        },
      };
    }
    id = (await runPayroll(ctx.company.id, ctx.actor, input)).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll");
  redirect(`/payroll/runs/${id}?created=1`);
}

export async function voidPayRunAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("payroll.manage");
  const id = str(form, "id");
  try {
    await voidPayRun(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll");
  redirect(`/payroll/runs/${id}?voided=1`);
}

export const payLiabilitiesAction = keepValues(async function payLiabilitiesAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("payroll.manage");
  try {
    await payPayrollLiabilities(ctx.company.id, ctx.actor, {
      date: requireDate(str(form, "date")),
      amount: amountOf(str(form, "amount"), ctx.company.currency, "Amount"),
      payFromAccountId: str(form, "payFromAccountId"),
      payee: str(form, "payee") || null,
      memo: str(form, "memo") || null,
    });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll/liabilities");
  redirect("/payroll/liabilities?paid=1");
});

export async function voidLiabilityAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("payroll.manage");
  try {
    await voidLiabilityPayment(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/payroll/liabilities");
  redirect("/payroll/liabilities?voided=1");
}
