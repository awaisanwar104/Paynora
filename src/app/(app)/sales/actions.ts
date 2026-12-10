"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import {
  createInvoice,
  receivePayment,
  saveCustomer,
  saveItem,
  voidInvoice,
  voidPayment,
} from "@/lib/documents/service";
import { amountOf, applicationSchema, optionalDate, parseContact, quantityOf, readPayload, requireDate } from "@/lib/documents/forms";
import { parseAmount } from "@/lib/money";

// ---------------------------------------------------------------- customers

export const saveCustomerAction = keepValues(async function saveCustomerAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const parsed = parseContact(form);
  if ("error" in parsed) return parsed;
  const id = form.get("id") ? String(form.get("id")) : undefined;
  let savedId: string;
  try {
    savedId = (await saveCustomer(ctx.company.id, ctx.actor, parsed.data, id)).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales/customers");
  if (id) return { ok: "Customer saved." };
  redirect(`/sales/customers/${savedId}`);
});

// ---------------------------------------------------------------- products and services

const itemSchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100),
  sku: z.string().trim().max(40).optional(),
  type: z.enum(["SERVICE", "NON_INVENTORY"]),
  description: z.string().trim().max(500).optional(),
  salesPrice: z.string().optional(),
  incomeAccountId: z.string().min(1, "Choose an income account."),
  purchaseCost: z.string().optional(),
  expenseAccountId: z.string().optional(),
  taxable: z.string().optional(),
  isActive: z.string().optional(),
});

export const saveItemAction = keepValues(async function saveItemAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const parsed = itemSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = form.get("id") ? String(form.get("id")) : undefined;
  const cur = ctx.company.currency;
  let savedId: string;
  try {
    let salesPrice: bigint | null, purchaseCost: bigint | null;
    try {
      salesPrice = parseAmount(d.salesPrice ?? "", cur);
      purchaseCost = parseAmount(d.purchaseCost ?? "", cur);
    } catch (e) {
      return { error: `${(e as Error).message}.` };
    }
    if ((salesPrice ?? 0n) < 0n || (purchaseCost ?? 0n) < 0n) return { error: "Prices can't be negative." };
    savedId = (await saveItem(ctx.company.id, ctx.actor, {
      name: d.name,
      sku: d.sku || null,
      type: d.type,
      description: d.description || null,
      salesPrice,
      incomeAccountId: d.incomeAccountId,
      purchaseCost,
      expenseAccountId: d.expenseAccountId || null,
      taxable: d.taxable === "1",
      ...(id ? { isActive: d.isActive === "1" } : {}),
    }, id)).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales/items");
  if (id) return { ok: "Saved." };
  redirect(`/sales/items/${savedId}`);
});

// ---------------------------------------------------------------- invoices

const invoicePayload = z.object({
  customerId: z.string(),
  date: z.string(),
  dueDate: z.string().optional(),
  memo: z.string().max(1000).default(""),
  projectId: z.string().default(""),
  lines: z.array(z.object({
    itemId: z.string().default(""),
    description: z.string().max(500).default(""),
    quantity: z.string().default(""),
    unitPrice: z.string().default(""),
    taxRateId: z.string().default(""),
  })).max(200),
});

export async function createInvoiceAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const cur = ctx.company.currency;
  let id: string;
  try {
    const p = readPayload(form, invoicePayload);
    const lines = p.lines
      .filter((l) => l.itemId || l.description.trim() || l.unitPrice.trim())
      .map((l, i) => ({
        itemId: l.itemId && !l.itemId.startsWith("acct:") ? l.itemId : null,
        accountId: l.itemId.startsWith("acct:") ? l.itemId.slice(5) : null,
        description: l.description,
        quantity: quantityOf(l.quantity, `Line ${i + 1}`),
        unitPrice: amountOf(l.unitPrice, cur, `Line ${i + 1}`),
        taxRateId: l.taxRateId || null,
      }));
    const inv = await createInvoice(ctx.company.id, ctx.actor, {
      customerId: p.customerId,
      date: requireDate(p.date),
      dueDate: optionalDate(p.dueDate),
      memo: p.memo || null,
      projectId: p.projectId || null,
      lines,
    });
    id = inv.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales");
  redirect(`/sales/invoices/${id}?created=1`);
}

export async function voidInvoiceAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  try {
    await voidInvoice(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales");
  redirect(`/sales/invoices/${id}?voided=1`);
}

// ---------------------------------------------------------------- payments

const paymentPayload = z.object({
  customerId: z.string(),
  date: z.string(),
  amount: z.string(),
  depositAccountId: z.string(),
  method: z.string().max(40).default(""),
  reference: z.string().max(60).default(""),
  memo: z.string().max(500).default(""),
  applications: z.array(applicationSchema).max(500),
});

export async function receivePaymentAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const cur = ctx.company.currency;
  let id: string;
  try {
    const p = readPayload(form, paymentPayload);
    const pay = await receivePayment(ctx.company.id, ctx.actor, {
      customerId: p.customerId,
      date: requireDate(p.date),
      amount: amountOf(p.amount, cur, "Amount"),
      depositAccountId: p.depositAccountId,
      method: p.method || null,
      reference: p.reference || null,
      memo: p.memo || null,
      applications: p.applications.map((a) => ({ docId: a.docId, amount: amountOf(a.amount, cur, "Applied amount") })),
    });
    id = pay.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales");
  redirect(`/sales/payments/${id}?created=1`);
}

export async function voidPaymentAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  try {
    await voidPayment(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales");
  redirect(`/sales/payments/${id}?voided=1`);
}
