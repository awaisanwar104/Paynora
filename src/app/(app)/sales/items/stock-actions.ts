"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { adjustStock, voidAdjustment } from "@/lib/inventory/service";
import { amountOf, quantityOf, requireDate } from "@/lib/documents/forms";
import { formatQuantity, parseQuantity } from "@/lib/documents/calc";
import { LedgerError } from "@/lib/ledger/validate";

/** Adjust stock either by a change ("+10", "-3") or by a counted quantity. */
export async function adjustStockAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const itemId = String(form.get("itemId"));
  try {
    const item = await db.item.findFirst({ where: { id: itemId, companyId: ctx.company.id } });
    if (!item) throw new LedgerError("Product not found.");
    const counted = String(form.get("counted") ?? "").trim();
    const change = String(form.get("change") ?? "").trim().replace(/^\+/, "");
    let delta: bigint;
    if (counted) delta = quantityOf(counted, "Counted quantity") - item.qtyOnHand;
    else if (change) {
      const neg = change.startsWith("-");
      const q = parseQuantity(neg ? change.slice(1) : change);
      if (q == null) throw new LedgerError("Enter how much stock to add or remove.");
      delta = neg ? -q : q;
    } else throw new LedgerError("Enter the counted quantity, or how much to add or remove.");
    if (delta === 0n) throw new LedgerError("That matches what's on hand already: nothing to adjust.");
    const valueText = String(form.get("value") ?? "").trim();
    await adjustStock(ctx.company.id, ctx.actor, {
      itemId, date: requireDate(String(form.get("date") ?? "")), quantityDelta: delta,
      value: valueText ? amountOf(valueText, ctx.company.currency, "Value") : delta > 0n && item.purchaseCost != null ? (delta * item.purchaseCost + 500n) / 1000n : null,
      offsetAccountId: String(form.get("offsetAccountId") ?? "") || null, memo: String(form.get("memo") ?? "") || null,
    });
    revalidatePath(`/sales/items/${itemId}`);
    return { ok: `${delta > 0n ? "Added" : "Removed"} ${formatQuantity(delta > 0n ? delta : -delta)}.` };
  } catch (e) {
    return toFormError(e);
  }
}

export async function voidAdjustmentAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await voidAdjustment(ctx.company.id, ctx.actor, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/sales/items");
  return { ok: "Adjustment voided." };
}
