"use server";
// Sales documents: invoices, estimates, sales receipts, credit notes and refunds, late fees, recurring invoices.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { createInvoice } from "@/lib/documents/service";
import {
  applyCreditNote, chargeLateFees, createCreditNote, createEstimate, createSalesReceipt, invoiceEstimate, refundCreditNote,
  removeCreditApplication, saveLateFeeSettings, setEstimateStatus, voidCreditNote, voidRefund, voidSalesReceipt,
} from "@/lib/documents/sales-more";
import { saveRecurring } from "@/lib/recurring/service";
import { contactCurrency, fxOf, salesLines, salesPayloadSchema } from "@/lib/documents/form-data";
import { amountOf, optionalDate, readPayload, requireDate } from "@/lib/documents/forms";
import { parseRate } from "@/lib/documents/calc";
import { LedgerError } from "@/lib/ledger/validate";
import { db } from "@/lib/db";
import { scheduleOf } from "@/lib/recurring/form";

const idOf = (form: FormData) => String(form.get("id") ?? "");

async function attempt(f: () => Promise<string | void>): Promise<FormState | string | void> {
  try {
    return await f();
  } catch (e) {
    return toFormError(e);
  }
}
const isErr = (r: unknown): r is FormState => typeof r === "object" && r !== null;

// ---------------------------------------------------------------- invoices

export async function createInvoiceAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, salesPayloadSchema);
    const cur = await contactCurrency("customer", ctx.company.id, p.customerId, ctx.company.currency);
    return (await createInvoice(ctx.company.id, ctx.actor, {
      customerId: p.customerId, date: requireDate(p.date), dueDate: optionalDate(p.dueDate), memo: p.memo || null,
      projectId: p.projectId || null, classId: p.classId || null, locationId: p.locationId || null, fxRate: fxOf(p.fxRate), lines: salesLines(p.lines, cur),
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/sales");
  redirect(`/sales/invoices/${r}?created=1`);
}

// ---------------------------------------------------------------- estimates

export async function createEstimateAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, salesPayloadSchema);
    const cur = await contactCurrency("customer", ctx.company.id, p.customerId, ctx.company.currency);
    return (await createEstimate(ctx.company.id, ctx.actor, {
      customerId: p.customerId, date: requireDate(p.date), expiryDate: p.expiryDate ? requireDate(p.expiryDate, "expiry date") : null, memo: p.memo || null, lines: salesLines(p.lines, cur),
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/sales/estimates");
  redirect(`/sales/estimates/${r}?created=1`);
}

export async function estimateStatusAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const status = String(form.get("status"));
  if (!["PENDING", "ACCEPTED", "DECLINED"].includes(status)) return { error: "Choose a status." };
  const r = await attempt(async () => { await setEstimateStatus(ctx.company.id, ctx.actor, idOf(form), status as "PENDING" | "ACCEPTED" | "DECLINED"); });
  if (isErr(r)) return r;
  revalidatePath(`/sales/estimates/${idOf(form)}`);
  return { ok: status === "ACCEPTED" ? "Marked as accepted." : status === "DECLINED" ? "Marked as declined." : "Marked as pending." };
}

export async function invoiceEstimateAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => (await invoiceEstimate(ctx.company.id, ctx.actor, idOf(form), requireDate(String(form.get("date") ?? "")))).id);
  if (isErr(r)) return r;
  revalidatePath("/sales");
  redirect(`/sales/invoices/${r}?created=1`);
}

// ---------------------------------------------------------------- sales receipts

export async function createSalesReceiptAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, salesPayloadSchema);
    return (await createSalesReceipt(ctx.company.id, ctx.actor, {
      customerId: p.customerId || null, date: requireDate(p.date), depositAccountId: p.depositAccountId, method: p.method || null, reference: p.reference || null,
      memo: p.memo || null, classId: p.classId || null, locationId: p.locationId || null, lines: salesLines(p.lines, ctx.company.currency),
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/sales/receipts");
  redirect(`/sales/receipts/${r}?created=1`);
}

export async function voidSalesReceiptAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await voidSalesReceipt(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/sales/receipts");
  redirect(`/sales/receipts/${idOf(form)}?voided=1`);
}

// ---------------------------------------------------------------- credit notes and refunds

export async function createCreditNoteAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, salesPayloadSchema);
    const cur = await contactCurrency("customer", ctx.company.id, p.customerId, ctx.company.currency);
    return (await createCreditNote(ctx.company.id, ctx.actor, {
      customerId: p.customerId, date: requireDate(p.date), memo: p.memo || null, fxRate: fxOf(p.fxRate), lines: salesLines(p.lines, cur),
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/sales/credits");
  redirect(`/sales/credits/${r}?created=1`);
}

export async function voidCreditNoteAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await voidCreditNote(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/sales/credits");
  redirect(`/sales/credits/${idOf(form)}?voided=1`);
}

export async function applyCreditNoteAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = idOf(form);
  const r = await attempt(async () => {
    const currency = String(form.get("currency"));
    const apps = [...form.entries()].filter(([k, v]) => k.startsWith("amt_") && String(v).trim())
      .map(([k, v]) => ({ docId: k.slice(4), amount: amountOf(String(v), currency, "Amount") })).filter((a) => a.amount > 0n);
    if (apps.length === 0) throw new LedgerError("Enter an amount against at least one invoice.");
    await applyCreditNote(ctx.company.id, ctx.actor, id, requireDate(String(form.get("date") ?? "")), apps);
  });
  if (isErr(r)) return r;
  revalidatePath("/sales");
  return { ok: "Credit applied." };
}

export async function removeCreditApplicationAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await removeCreditApplication(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/sales");
  return { ok: "Removed. The credit is available again." };
}

export async function refundCreditNoteAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = idOf(form);
  const r = await attempt(async () => {
    await refundCreditNote(ctx.company.id, ctx.actor, {
      creditNoteId: id, date: requireDate(String(form.get("date") ?? "")), amount: amountOf(String(form.get("amount") ?? ""), String(form.get("currency")), "Amount"),
      accountId: String(form.get("accountId") ?? ""), reference: String(form.get("reference") ?? "") || null, fxRate: fxOf(String(form.get("fxRate") ?? "")),
    });
  });
  if (isErr(r)) return r;
  revalidatePath(`/sales/credits/${id}`);
  return { ok: "Refund recorded." };
}

export async function voidRefundAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await voidRefund(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/sales/credits");
  return { ok: "Refund voided." };
}

// ---------------------------------------------------------------- late fees

export async function saveLateFeesAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("company.manage");
  const type = String(form.get("type") ?? "");
  const r = await attempt(async () => {
    const graceDays = Number(form.get("graceDays") ?? 0);
    if (!Number.isInteger(graceDays)) throw new LedgerError("Grace days must be a whole number.");
    await saveLateFeeSettings(ctx.company.id, ctx.actor, {
      type: type === "FIXED" || type === "PERCENT" ? type : null,
      amount: type === "FIXED" ? amountOf(String(form.get("amount") ?? ""), ctx.company.currency, "Fee") : null,
      bps: type === "PERCENT" ? parseRate(String(form.get("percent") ?? "")) : null,
      graceDays, accountId: String(form.get("accountId") ?? "") || null, auto: form.get("auto") === "1",
    });
  });
  if (isErr(r)) return r;
  revalidatePath("/sales/late-fees");
  return { ok: type ? "Late fee settings saved." : "Late fees turned off." };
}

export async function chargeLateFeesAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const ids = form.getAll("invoiceId").map(String);
  if (ids.length === 0) return { error: "Tick at least one invoice." };
  let n = 0;
  const r = await attempt(async () => { n = (await chargeLateFees(ctx.company.id, ctx.actor, ids, new Date())).length; });
  if (isErr(r)) return r;
  revalidatePath("/sales");
  return { ok: `Created ${n} late fee invoice${n === 1 ? "" : "s"}.` };
}

// ---------------------------------------------------------------- recurring invoices

export async function createRecurringInvoiceAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, salesPayloadSchema);
    const cur = await contactCurrency("customer", ctx.company.id, p.customerId, ctx.company.currency);
    const cust = await db.customer.findFirst({ where: { id: p.customerId, companyId: ctx.company.id } });
    const lines = salesLines(p.lines, cur);
    if (lines.length === 0) throw new LedgerError("Add at least one line.");
    await saveRecurring(ctx.company.id, ctx.actor, {
      ...scheduleOf(p), kind: "INVOICE",
      payload: {
        customerId: p.customerId, memo: p.memo, termsDays: cust?.terms ?? ctx.company.defaultTerms, classId: p.classId, locationId: p.locationId,
        lines: lines.map((l) => ({ itemId: l.itemId ?? "", accountId: l.accountId ?? "", description: l.description, quantity: String(l.quantity), unitPrice: String(l.unitPrice), taxRateId: l.taxRateId ?? "" })),
      },
    });
  });
  if (isErr(r)) return r;
  revalidatePath("/recurring");
  redirect("/recurring?created=1");
}
