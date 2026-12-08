"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import { keepValues } from "@/lib/keep-values";
import type { FormState } from "@/components/form";
import { amountOf } from "@/lib/documents/forms";
import { saveProject } from "@/lib/projects/service";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export const saveProjectAction = keepValues(async function saveProjectAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const cur = ctx.company.currency;
  const id = str(form, "id") || undefined;
  let savedId: string;
  try {
    const rate = str(form, "hourlyRate"), budget = str(form, "budget");
    savedId = (await saveProject(ctx.company.id, ctx.actor, {
      name: str(form, "name"),
      customerId: str(form, "customerId") || null,
      status: id && str(form, "status") === "COMPLETED" ? "COMPLETED" : "ACTIVE",
      hourlyRate: rate ? amountOf(rate, cur, "Hourly rate") : null,
      budget: budget ? amountOf(budget, cur, "Budget") : null,
      notes: str(form, "notes") || null,
    }, id)).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/projects");
  if (id) return { ok: "Project saved." };
  redirect(`/projects/${savedId}?created=1`);
});
