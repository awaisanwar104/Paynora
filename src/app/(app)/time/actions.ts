"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import { amountOf, requireDate } from "@/lib/documents/forms";
import { deleteTime, invoiceTime, logTime, parseDuration } from "@/lib/projects/service";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export const logTimeAction = keepValues(async function logTimeAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const rate = str(form, "rate");
    const who = str(form, "who");
    await logTime(ctx.company.id, ctx.actor, {
      date: requireDate(str(form, "date")),
      minutes: parseDuration(str(form, "duration")),
      employeeId: who.startsWith("emp:") ? who.slice(4) : null,
      customerId: str(form, "customerId") || null,
      projectId: str(form, "projectId") || null,
      itemId: str(form, "itemId") || null,
      description: str(form, "description") || null,
      billable: form.get("billable") === "1",
      rate: rate ? amountOf(rate, ctx.company.currency, "Rate") : null,
    });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/time");
  return { ok: "Time logged." };
});

export async function deleteTimeAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await deleteTime(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/time");
  return { ok: "Deleted." };
}

export async function billTimeAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let id: string;
  try {
    const entryIds = form.getAll("entry").map(String);
    id = (await invoiceTime(ctx.company.id, ctx.actor, {
      customerId: str(form, "customerId"),
      entryIds,
      date: requireDate(str(form, "date"), "invoice date"),
      incomeAccountId: str(form, "incomeAccountId") || null,
    })).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/time");
  redirect(`/sales/invoices/${id}?created=1`);
}
