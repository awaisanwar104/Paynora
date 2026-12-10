"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { deleteTrip, logTrip, saveMileageSettings } from "@/lib/mileage/service";
import { amountOf, quantityOf, requireDate } from "@/lib/documents/forms";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function logTripAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    if (!str(form, "distance")) throw new Error("Enter the distance.");
    await logTrip(ctx.company.id, ctx.actor, {
      date: requireDate(str(form, "date")), driver: str(form, "driver") || ctx.user.name, vehicle: str(form, "vehicle") || null,
      origin: str(form, "origin") || null, destination: str(form, "destination") || null, purpose: str(form, "purpose"),
      distance: quantityOf(str(form, "distance"), "Distance"), business: str(form, "business") !== "0",
      rate: str(form, "rate") ? amountOf(str(form, "rate"), ctx.company.currency, "Rate") : null, customerId: str(form, "customerId") || null,
    });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/mileage");
  return { ok: "Trip logged." };
}

export async function deleteTripAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await deleteTrip(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/mileage");
  return { ok: "Deleted." };
}

export async function mileageSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("company.manage");
  try {
    await saveMileageSettings(ctx.company.id, ctx.actor, { rate: str(form, "rate") ? amountOf(str(form, "rate"), ctx.company.currency, "Rate") : null, unit: str(form, "unit") === "km" ? "km" : "mi" });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/mileage");
  return { ok: "Saved." };
}
