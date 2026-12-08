"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import { saveTaxRate } from "@/lib/documents/service";
import { parseRate } from "@/lib/documents/calc";
import { db } from "@/lib/db";

const schema = z.object({ name: z.string().trim().min(1, "Name the tax rate.").max(60), rate: z.string(), accountId: z.string().optional() });

export const createTaxRateAction = keepValues(async function createTaxRateAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await saveTaxRate(ctx.company.id, ctx.actor, { name: parsed.data.name, rateBps: parseRate(parsed.data.rate), accountId: parsed.data.accountId || null });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/taxes");
  return { ok: `Added ${parsed.data.name}.` };
});

export async function toggleTaxRateAction(form: FormData) {
  const ctx = await requirePermission("accounts.manage");
  const id = String(form.get("id"));
  const rate = await db.taxRate.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!rate) return;
  await saveTaxRate(ctx.company.id, ctx.actor, { name: rate.name, rateBps: rate.rateBps, accountId: rate.accountId, isActive: !rate.isActive }, id);
  revalidatePath("/taxes");
}
