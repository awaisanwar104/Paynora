"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createAccount, updateAccount } from "@/lib/ledger/service";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { keepValues } from "@/lib/keep-values";

const schema = z.object({
  code: z.string().trim().regex(/^[0-9A-Za-z.-]{1,12}$/, "Use up to 12 letters or numbers for the code."),
  name: z.string().trim().min(2, "Enter an account name.").max(100),
  type: z.enum(["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"]),
  detailType: z.string().trim().min(1, "Choose a detail type.").max(60),
  description: z.string().trim().max(500).optional(),
  parentId: z.string().optional(),
});

export const createAccountAction = keepValues(async function createAccountAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let id: string;
  try {
    const a = await createAccount(ctx.company.id, ctx.actor, {
      ...parsed.data,
      description: parsed.data.description || null,
      parentId: parsed.data.parentId || null,
    });
    id = a.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/accounts");
  redirect(`/accounts/${id}`);
});

export const updateAccountAction = keepValues(async function updateAccountAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const id = String(form.get("id"));
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await updateAccount(ctx.company.id, ctx.actor, id, {
      ...parsed.data,
      description: parsed.data.description || null,
      parentId: parsed.data.parentId || null,
    });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath(`/accounts/${id}`);
  return { ok: "Account saved." };
});

export async function setAccountActiveAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const id = String(form.get("id"));
  const active = form.get("active") === "true";
  try {
    await updateAccount(ctx.company.id, ctx.actor, id, { isActive: active });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath(`/accounts/${id}`);
  return { ok: active ? "Account reactivated." : "Account made inactive." };
}
