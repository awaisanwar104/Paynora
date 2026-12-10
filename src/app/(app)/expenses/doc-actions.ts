"use server";
// Bills, expenses, purchase orders, vendor credits and recurring bills.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { createBill, createExpense } from "@/lib/documents/service";
import {
  applyVendorCredit, billPurchaseOrder, closePurchaseOrder, createPurchaseOrder, createVendorCredit, recordVendorRefund,
  removeVendorCreditApplication, voidVendorCredit, voidVendorRefund,
} from "@/lib/documents/purchases-more";
import { saveRecurring } from "@/lib/recurring/service";
import { scheduleOf } from "@/lib/recurring/form";
import { contactCurrency, fxOf, spendLines, spendPayloadSchema } from "@/lib/documents/form-data";
import { amountOf, optionalDate, quantityOf, readPayload, requireDate } from "@/lib/documents/forms";
import { LedgerError } from "@/lib/ledger/validate";
import { db } from "@/lib/db";

const idOf = (form: FormData) => String(form.get("id") ?? "");
async function attempt(f: () => Promise<string | void>): Promise<FormState | string | void> {
  try {
    return await f();
  } catch (e) {
    return toFormError(e);
  }
}
const isErr = (r: unknown): r is FormState => typeof r === "object" && r !== null;

export async function createBillAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, spendPayloadSchema);
    const cur = await contactCurrency("vendor", ctx.company.id, p.partyId, ctx.company.currency);
    return (await createBill(ctx.company.id, ctx.actor, {
      vendorId: p.partyId, billNumber: p.reference || null, date: requireDate(p.date), dueDate: optionalDate(p.dueDate), memo: p.memo || null,
      projectId: p.projectId || null, classId: p.classId || null, locationId: p.locationId || null, fxRate: fxOf(p.fxRate), lines: spendLines(p.lines, cur),
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/expenses");
  redirect(`/expenses/bills/${r}?created=1`);
}

export async function createExpenseAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, spendPayloadSchema);
    return (await createExpense(ctx.company.id, ctx.actor, {
      vendorId: p.partyId || null, date: requireDate(p.date), paymentAccountId: p.accountId, reference: p.reference || null, memo: p.memo || null,
      projectId: p.projectId || null, classId: p.classId || null, locationId: p.locationId || null, lines: spendLines(p.lines, ctx.company.currency),
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/expenses/spend");
  redirect(`/expenses/spend/${r}?created=1`);
}

// ---------------------------------------------------------------- purchase orders

export async function createPurchaseOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, spendPayloadSchema);
    const cur = await contactCurrency("vendor", ctx.company.id, p.partyId, ctx.company.currency);
    const lines = p.lines.filter((l) => l.target || l.unitCost.trim()).map((l, i) => {
      if (!l.target) throw new LedgerError(`Line ${i + 1}: choose a category or product.`);
      const isItem = l.target.startsWith("item:");
      return {
        itemId: isItem ? l.target.slice(5) : null, accountId: isItem ? null : l.target.replace(/^acct:/, ""), description: l.description || null,
        quantity: l.quantity.trim() ? quantityOf(l.quantity, `Line ${i + 1}`) : 1000n, unitCost: amountOf(l.unitCost, cur, `Line ${i + 1}`),
      };
    });
    return (await createPurchaseOrder(ctx.company.id, ctx.actor, {
      vendorId: p.partyId, date: requireDate(p.date), expectedDate: optionalDate(p.reference), memo: p.memo || null, shipTo: p.shipTo || null, lines,
    })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/expenses/purchase-orders");
  redirect(`/expenses/purchase-orders/${r}?created=1`);
}

export async function billPurchaseOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => (await billPurchaseOrder(ctx.company.id, ctx.actor, idOf(form), {
    date: requireDate(String(form.get("date") ?? "")), billNumber: String(form.get("billNumber") ?? "") || null, fxRate: fxOf(String(form.get("fxRate") ?? "")),
  })).id);
  if (isErr(r)) return r;
  revalidatePath("/expenses");
  redirect(`/expenses/bills/${r}?created=1`);
}

export async function closePurchaseOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const reopen = form.get("reopen") === "1";
  const r = await attempt(async () => { await closePurchaseOrder(ctx.company.id, ctx.actor, idOf(form), reopen); });
  if (isErr(r)) return r;
  revalidatePath("/expenses/purchase-orders");
  return { ok: reopen ? "Reopened." : "Closed." };
}

// ---------------------------------------------------------------- vendor credits

export async function createVendorCreditAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, spendPayloadSchema);
    const cur = await contactCurrency("vendor", ctx.company.id, p.partyId, ctx.company.currency);
    const lines = spendLines(p.lines, cur).map((l, i) => {
      if (!l.accountId) throw new LedgerError(`Line ${i + 1}: choose a category.`);
      return { accountId: l.accountId, amount: l.amount, description: l.description || null };
    });
    return (await createVendorCredit(ctx.company.id, ctx.actor, { vendorId: p.partyId, date: requireDate(p.date), reference: p.reference || null, memo: p.memo || null, fxRate: fxOf(p.fxRate), lines })).id;
  });
  if (isErr(r)) return r;
  revalidatePath("/expenses/credits");
  redirect(`/expenses/credits/${r}?created=1`);
}

export async function voidVendorCreditAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await voidVendorCredit(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/expenses/credits");
  redirect(`/expenses/credits/${idOf(form)}?voided=1`);
}

export async function applyVendorCreditAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const currency = String(form.get("currency"));
    const apps = [...form.entries()].filter(([k, v]) => k.startsWith("amt_") && String(v).trim())
      .map(([k, v]) => ({ docId: k.slice(4), amount: amountOf(String(v), currency, "Amount") })).filter((a) => a.amount > 0n);
    if (apps.length === 0) throw new LedgerError("Enter an amount against at least one bill.");
    await applyVendorCredit(ctx.company.id, ctx.actor, idOf(form), requireDate(String(form.get("date") ?? "")), apps);
  });
  if (isErr(r)) return r;
  revalidatePath("/expenses");
  return { ok: "Credit applied." };
}

export async function removeVendorCreditApplicationAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await removeVendorCreditApplication(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/expenses");
  return { ok: "Removed. The credit is available again." };
}

export async function vendorRefundAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    await recordVendorRefund(ctx.company.id, ctx.actor, {
      creditId: idOf(form), date: requireDate(String(form.get("date") ?? "")), amount: amountOf(String(form.get("amount") ?? ""), String(form.get("currency")), "Amount"),
      accountId: String(form.get("accountId") ?? ""), reference: String(form.get("reference") ?? "") || null, fxRate: fxOf(String(form.get("fxRate") ?? "")),
    });
  });
  if (isErr(r)) return r;
  revalidatePath("/expenses/credits");
  return { ok: "Refund recorded." };
}

export async function voidVendorRefundAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => { await voidVendorRefund(ctx.company.id, ctx.actor, idOf(form)); });
  if (isErr(r)) return r;
  revalidatePath("/expenses/credits");
  return { ok: "Refund voided." };
}

// ---------------------------------------------------------------- recurring bills

export async function createRecurringBillAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const r = await attempt(async () => {
    const p = readPayload(form, spendPayloadSchema);
    const cur = await contactCurrency("vendor", ctx.company.id, p.partyId, ctx.company.currency);
    const vendor = await db.vendor.findFirst({ where: { id: p.partyId, companyId: ctx.company.id } });
    const lines = spendLines(p.lines, cur).map((l, i) => {
      if (!l.accountId) throw new LedgerError(`Line ${i + 1}: choose a category.`);
      return { accountId: l.accountId, amount: String(l.amount), description: l.description };
    });
    if (lines.length === 0) throw new LedgerError("Add at least one line.");
    await saveRecurring(ctx.company.id, ctx.actor, {
      ...scheduleOf(p), kind: "BILL",
      payload: { vendorId: p.partyId, billNumber: p.reference, memo: p.memo, termsDays: vendor?.terms ?? ctx.company.defaultTerms, classId: p.classId, locationId: p.locationId, lines },
    });
  });
  if (isErr(r)) return r;
  revalidatePath("/recurring");
  redirect("/recurring?created=1");
}
