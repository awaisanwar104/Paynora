"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import { createBill, createExpense, payBills, saveVendor, voidBill, voidBillPayment, voidExpense } from "@/lib/documents/service";
import { LedgerError } from "@/lib/ledger/validate";
import { amountOf, applicationSchema, optionalDate, parseContact, readPayload, requireDate, spendLineSchema } from "@/lib/documents/forms";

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

const spendPayload = z.object({
  partyId: z.string().default(""),
  date: z.string(),
  dueDate: z.string().optional(),
  accountId: z.string().default(""),
  reference: z.string().max(60).default(""),
  memo: z.string().max(1000).default(""),
  projectId: z.string().default(""),
  lines: z.array(spendLineSchema).max(200),
});

function spendLines(lines: z.infer<typeof spendPayload>["lines"], cur: string) {
  return lines
    .filter((l) => l.accountId || l.amount.trim() || l.description.trim())
    .map((l, i) => {
      if (!l.accountId) throw new LedgerError(`Line ${i + 1}: choose a category.`);
      return { accountId: l.accountId, amount: amountOf(l.amount, cur, `Line ${i + 1}`), description: l.description || null };
    });
}

export async function createBillAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let id: string;
  try {
    const p = readPayload(form, spendPayload);
    const bill = await createBill(ctx.company.id, ctx.actor, {
      vendorId: p.partyId,
      billNumber: p.reference || null,
      date: requireDate(p.date),
      dueDate: optionalDate(p.dueDate),
      memo: p.memo || null,
      projectId: p.projectId || null,
      lines: spendLines(p.lines, ctx.company.currency),
    });
    id = bill.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses");
  redirect(`/expenses/bills/${id}?created=1`);
}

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

export async function createExpenseAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let id: string;
  try {
    const p = readPayload(form, spendPayload);
    const exp = await createExpense(ctx.company.id, ctx.actor, {
      vendorId: p.partyId || null,
      date: requireDate(p.date),
      paymentAccountId: p.accountId,
      reference: p.reference || null,
      memo: p.memo || null,
      projectId: p.projectId || null,
      lines: spendLines(p.lines, ctx.company.currency),
    });
    id = exp.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/expenses/spend");
  redirect(`/expenses/spend/${id}?created=1`);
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
  applications: z.array(applicationSchema).max(500),
});

export async function payBillsAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const cur = ctx.company.currency;
  let id: string;
  try {
    const p = readPayload(form, billPaymentPayload);
    const bp = await payBills(ctx.company.id, ctx.actor, {
      vendorId: p.vendorId,
      date: requireDate(p.date),
      amount: amountOf(p.amount, cur, "Amount"),
      paymentAccountId: p.paymentAccountId,
      reference: p.reference || null,
      memo: p.memo || null,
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
