"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import { contactCurrency, fxOf } from "@/lib/documents/form-data";
import { payBills, saveVendor, voidBill, voidBillPayment, voidExpense } from "@/lib/documents/service";
import { amountOf, applicationSchema, optionalDate, parseContact, readPayload, requireDate } from "@/lib/documents/forms";

export const saveVendorAction = keepValues(async function saveVendorAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const parsed = parseContact(form);
  if ("error" in parsed) return parsed;
  const id = form.get("id") ? String(form.get("id")) : undefined;
  let savedId: string;
  try {
    savedId = (await saveVendor(ctx.company.id, ctx.actor, parsed.data, id)).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses/vendors");
  if (id) return { ok: "Vendor saved." };
  redirect(`/expenses/vendors/${savedId}`);
});

export async function voidBillAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  try {
    await voidBill(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses");
  redirect(`/expenses/bills/${id}?voided=1`);
}

export async function voidExpenseAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  try {
    await voidExpense(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses/spend");
  redirect(`/expenses/spend/${id}?voided=1`);
}

const billPaymentPayload = z.object({
  vendorId: z.string(),
  date: z.string(),
  amount: z.string(),
  paymentAccountId: z.string(),
  reference: z.string().max(60).default(""),
  memo: z.string().max(500).default(""),
  fxRate: z.string().default(""),
  applications: z.array(applicationSchema).max(500),
});

export async function payBillsAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let cur = ctx.company.currency;
  let id: string;
  try {
    const p = readPayload(form, billPaymentPayload);
    cur = await contactCurrency("vendor", ctx.company.id, p.vendorId, cur);
    const bp = await payBills(ctx.company.id, ctx.actor, {
      vendorId: p.vendorId,
      date: requireDate(p.date),
      amount: amountOf(p.amount, cur, "Amount"),
      paymentAccountId: p.paymentAccountId,
      reference: p.reference || null,
      memo: p.memo || null,
      fxRate: fxOf(p.fxRate),
      applications: p.applications.map((a) => ({ docId: a.docId, amount: amountOf(a.amount, cur, "Applied amount") })),
    });
    id = bp.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses");
  redirect(`/expenses/payments/${id}?created=1`);
}

export async function voidBillPaymentAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  try {
    await voidBillPayment(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses");
  redirect(`/expenses/payments/${id}?voided=1`);
}
