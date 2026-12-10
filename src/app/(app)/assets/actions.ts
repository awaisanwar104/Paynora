"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { disposeAsset, runDepreciation, saveAsset, undoDepreciation, undoDisposal } from "@/lib/assets/service";
import { amountOf, requireDate } from "@/lib/documents/forms";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function saveAssetAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(form, "id") || undefined;
  const cur = ctx.company.currency;
  let assetId: string;
  try {
    const years = Number(str(form, "lifeYears") || "0"), months = Number(str(form, "lifeMonths") || "0");
    const a = await saveAsset(ctx.company.id, ctx.actor, {
      name: str(form, "name"), description: str(form, "description") || null, assetAccountId: str(form, "assetAccountId"),
      accumAccountId: str(form, "accumAccountId") || null, expenseAccountId: str(form, "expenseAccountId") || null,
      purchaseDate: requireDate(str(form, "purchaseDate"), "purchase date"), cost: amountOf(str(form, "cost"), cur, "Cost"),
      salvage: amountOf(str(form, "salvage"), cur, "Salvage value"), lifeMonths: Math.round(years * 12 + months),
    }, id);
    assetId = a.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/assets");
  redirect(`/assets/${assetId}`);
}

export async function runDepreciationAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let through: string;
  try {
    const run = await runDepreciation(ctx.company.id, ctx.actor, requireDate(str(form, "through"), "month"));
    through = run.throughDate.toISOString().slice(0, 10);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/assets");
  redirect(`/assets?posted=${through}`);
}

export async function undoDepreciationAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await undoDepreciation(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/assets");
  return { ok: "Depreciation run undone." };
}

export async function disposeAssetAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(form, "id");
  try {
    await disposeAsset(ctx.company.id, ctx.actor, id, { date: requireDate(str(form, "date")), proceeds: amountOf(str(form, "proceeds"), ctx.company.currency, "Sale price"), depositAccountId: str(form, "depositAccountId") || null });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath(`/assets/${id}`);
  return { ok: "Asset disposed of." };
}

export async function undoDisposalAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(form, "id");
  try {
    await undoDisposal(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath(`/assets/${id}`);
  return { ok: "Disposal undone." };
}
