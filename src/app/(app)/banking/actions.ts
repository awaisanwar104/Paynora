"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { LedgerError } from "@/lib/ledger/validate";
import {
  addTransaction, deleteRule, excludeTransaction, finishReconciliation, importStatement, matchTransaction,
  saveRule, setCategory, undoReconciliation, undoTransaction,
} from "@/lib/banking/service";
import { attachReceiptToBankLine, deleteReceipt, expenseFromReceipt, saveReceipt } from "@/lib/receipts/service";
import { amountOf, optionalDate, readPayload, requireDate } from "@/lib/documents/forms";
import { parseAmount } from "@/lib/money";

const done = (path = "/banking") => revalidatePath(path, "layout");

// ---------------------------------------------------------------- import

const importPayload = z.object({
  accountId: z.string(),
  fileName: z.string().max(200),
  format: z.enum(["csv", "ofx"]),
  rows: z.array(z.object({ date: z.string(), description: z.string().max(300), amount: z.string().regex(/^-?\d+$/), fitId: z.string().max(100).optional() })).max(5000),
});

export async function importAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let msg: string;
  try {
    const p = readPayload(form, importPayload);
    const r = await importStatement(ctx.company.id, ctx.actor, { ...p, rows: p.rows.map((x) => ({ ...x, amount: BigInt(x.amount) })) });
    msg = `added=${r.added}&dup=${r.duplicates}&auto=${r.autoAdded}`;
  } catch (e) {
    return toFormError(e);
  }
  done();
  redirect(`/banking?imported=1&${msg}`);
}

// ---------------------------------------------------------------- review

export async function reviewAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  const op = String(form.get("op"));
  const categoryAccountId = String(form.get("categoryAccountId") ?? "") || undefined;
  const payee = form.has("payee") ? String(form.get("payee")).trim().slice(0, 100) || null : undefined;
  try {
    if (op === "add") await addTransaction(ctx.company.id, ctx.actor, id, { categoryAccountId, payee });
    else if (op === "match") await matchTransaction(ctx.company.id, ctx.actor, id, String(form.get("entryId")));
    else if (op === "exclude") await excludeTransaction(ctx.company.id, ctx.actor, id);
    else if (op === "undo") await undoTransaction(ctx.company.id, ctx.actor, id);
    else if (op === "category") await setCategory(ctx.company.id, id, categoryAccountId ?? null, payee);
    else throw new LedgerError("Unknown action.");
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: op };
}

/** Add every selected line that has a category. */
export async function addManyAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const ids = form.getAll("ids").map(String);
  if (ids.length === 0) return { error: "Tick the lines to add." };
  let added = 0;
  const failed: string[] = [];
  for (const id of ids) {
    try { await addTransaction(ctx.company.id, ctx.actor, id, {}); added++; }
    catch (e) { if (e instanceof LedgerError) failed.push(e.message); else throw e; }
  }
  done();
  return failed.length ? { error: `Added ${added}. ${failed.length} not added: ${[...new Set(failed)].join(" ")}` } : { ok: `Added ${added} line${added === 1 ? "" : "s"} to your books.` };
}

// ---------------------------------------------------------------- rules

const ruleSchema = z.object({
  name: z.string().trim().max(80).default(""),
  contains: z.string().trim().min(1, "Enter the text to look for.").max(100),
  direction: z.enum(["ANY", "IN", "OUT"]),
  bankAccountId: z.string().optional(),
  amountMin: z.string().optional(),
  amountMax: z.string().optional(),
  categoryAccountId: z.string().min(1, "Choose a category."),
  payee: z.string().trim().max(100).optional(),
  priority: z.coerce.number().int().min(0).max(1000).default(100),
  autoAdd: z.string().optional(),
  isActive: z.string().optional(),
});

export async function saveRuleAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const parsed = ruleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = form.get("id") ? String(form.get("id")) : undefined;
  try {
    const cur = ctx.company.currency;
    await saveRule(ctx.company.id, ctx.actor, {
      name: d.name, contains: d.contains, direction: d.direction, bankAccountId: d.bankAccountId || null,
      amountMin: d.amountMin ? amountOf(d.amountMin, cur, "Smallest amount") : null,
      amountMax: d.amountMax ? amountOf(d.amountMax, cur, "Largest amount") : null,
      categoryAccountId: d.categoryAccountId, payee: d.payee || null, priority: d.priority, autoAdd: d.autoAdd === "1",
      ...(id ? { isActive: d.isActive === "1" } : {}),
    }, id);
  } catch (e) {
    return toFormError(e);
  }
  done();
  redirect("/banking/rules?saved=1");
}

export async function deleteRuleAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await deleteRule(ctx.company.id, ctx.actor, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  done();
  redirect("/banking/rules?deleted=1");
}

// ---------------------------------------------------------------- reconcile

const reconcilePayload = z.object({ accountId: z.string(), statementDate: z.string(), statementBalance: z.string(), lineIds: z.array(z.string()).max(10000) });

export async function finishReconcileAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const p = readPayload(form, reconcilePayload);
    await finishReconciliation(ctx.company.id, ctx.actor, {
      accountId: p.accountId, statementDate: requireDate(p.statementDate, "statement date"),
      statementBalance: amountOf(p.statementBalance, ctx.company.currency, "Ending balance"), lineIds: p.lineIds,
    });
  } catch (e) {
    return toFormError(e);
  }
  done();
  redirect("/banking/reconcile?finished=1");
}

export async function undoReconcileAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await undoReconciliation(ctx.company.id, ctx.actor, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: "Reconciliation undone. Its lines are uncleared again." };
}

// ---------------------------------------------------------------- receipts

export async function uploadReceiptAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  try {
    let amount: bigint | null = null;
    try { amount = parseAmount(String(form.get("amount") ?? ""), ctx.company.currency); } catch { return { error: "Enter a valid amount." }; }
    await saveReceipt(ctx.company.id, ctx.actor, { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }, {
      vendorName: String(form.get("vendorName") ?? "").trim().slice(0, 100) || null,
      date: optionalDate(String(form.get("date") ?? "")),
      amount,
      note: String(form.get("note") ?? "").trim().slice(0, 300) || null,
    });
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: "Receipt saved." };
}

export async function receiptToExpenseAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let expenseId: string;
  try {
    const amount = amountOf(String(form.get("amount") ?? ""), ctx.company.currency, "Amount");
    if (amount <= 0n) throw new LedgerError("Enter the amount on the receipt.");
    expenseId = (await expenseFromReceipt(ctx.company.id, ctx.actor, String(form.get("id")), {
      vendorId: String(form.get("vendorId") ?? "") || null,
      date: requireDate(String(form.get("date") ?? "")),
      paymentAccountId: String(form.get("paymentAccountId") ?? ""),
      categoryAccountId: String(form.get("categoryAccountId") ?? ""),
      amount,
    })).id;
  } catch (e) {
    return toFormError(e);
  }
  done();
  revalidatePath("/expenses/spend");
  redirect(`/expenses/spend/${expenseId}?created=1`);
}

export async function attachReceiptAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await attachReceiptToBankLine(ctx.company.id, ctx.actor, String(form.get("id")), String(form.get("bankTransactionId") ?? "") || null);
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: "Saved." };
}

export async function deleteReceiptAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await deleteReceipt(ctx.company.id, ctx.actor, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: "Deleted." };
}
