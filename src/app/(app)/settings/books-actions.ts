"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { requireCompany, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { deleteBudget, saveBudget, saveTag, type TagKind } from "@/lib/tracking/service";
import { deleteExchangeRate, saveExchangeRate } from "@/lib/currencies/service";
import { refreshRates } from "@/lib/currencies/auto";
import { parseFxRate } from "@/lib/fx";
import { amountOf, requireDate } from "@/lib/documents/forms";
import { disableTwoFactor, enableTwoFactor, checkSecondFactor, newSecret, sealSecret, openSecret } from "@/lib/two-factor";
import { previewImport, runImport, type ListKind, type ImportRow } from "@/lib/imports/lists";
import { LedgerError } from "@/lib/ledger/validate";
import { emailOutcome, sendEmail } from "@/lib/email/send";
import { render } from "@/lib/email/templates";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// ---------------------------------------------------------------- classes and locations

export async function saveTagAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const kind: TagKind = str(form, "kind") === "location" ? "location" : "class";
  const id = str(form, "id") || undefined;
  try {
    await saveTag(ctx.company.id, ctx.actor, kind, { name: str(form, "name"), isActive: form.has("toggle") ? str(form, "active") === "1" : undefined }, id);
  } catch (e) {
    return { ...toFormError(e), values: { name: str(form, "name") } };
  }
  revalidatePath("/settings/tracking");
  return { ok: id ? "Saved." : `Added ${kind}.` };
}

// ---------------------------------------------------------------- exchange rates

export async function saveRateAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  try {
    await saveExchangeRate(ctx.company.id, ctx.actor, { currency: str(form, "currency"), date: requireDate(str(form, "date")), rate: parseFxRate(str(form, "rate")) });
  } catch (e) {
    return { ...toFormError(e), values: { currency: str(form, "currency"), rate: str(form, "rate"), date: str(form, "date") } };
  }
  revalidatePath("/settings/currencies");
  return { ok: "Rate saved." };
}

export async function deleteRateAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  try {
    await deleteExchangeRate(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/currencies");
  return { ok: "Removed." };
}

export async function fetchRatesAction(_s: FormState, _f: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  try {
    const r = await refreshRates(ctx.company.id, ctx.actor);
    revalidatePath("/settings/currencies");
    if (r.saved.length === 0 && r.kept.length === 0) return r.missing.length ? { error: `No rate service publishes ${r.missing.join(", ")}. Type those rates by hand.` } : { error: "Set a currency on a customer or vendor first." };
    const parts = [r.saved.length && `Saved ${r.saved.join(", ")}.`, r.kept.length && `Kept the rate you typed today for ${r.kept.join(", ")}.`, r.missing.length && `No published rate for ${r.missing.join(", ")}.`].filter(Boolean);
    return { ok: parts.join(" ") };
  } catch (e) {
    return toFormError(e);
  }
}

export async function autoRatesAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const on = str(form, "on") === "1";
  await db.company.update({ where: { id: ctx.company.id }, data: { autoRates: on } });
  await audit(db, ctx.company.id, ctx.actor, { action: "company.autorates", entityType: "Company", entityId: ctx.company.id, summary: on ? "Turned on daily exchange rates" : "Turned off daily exchange rates" });
  revalidatePath("/settings/currencies");
  return { ok: on ? "Rates will update once a day." : "Automatic rates are off." };
}

// ---------------------------------------------------------------- budgets

export async function saveBudgetAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  const id = str(form, "id") || undefined;
  let budgetId: string;
  try {
    const amounts: Record<string, bigint[]> = {};
    for (const accountId of form.getAll("account").map(String)) {
      const months = Array.from({ length: 12 }, (_, i) => amountOf(str(form, `m_${accountId}_${i}`), ctx.company.currency, "A budget amount"));
      if (months.some((m) => m !== 0n)) amounts[accountId] = months;
    }
    budgetId = await saveBudget(ctx.company.id, ctx.actor, {
      name: str(form, "name"), fiscalYear: Number(str(form, "fiscalYear")), classId: str(form, "classId") || null, locationId: str(form, "locationId") || null, amounts,
    }, id);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/budgets");
  redirect(`/settings/budgets/${budgetId}?saved=1`);
}

export async function deleteBudgetAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("accounts.manage");
  try {
    await deleteBudget(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/budgets");
  redirect("/settings/budgets");
}

// ---------------------------------------------------------------- two-step login

const SETUP_COOKIE = "pn_2fa_setup";

/** Start setting up: keep a fresh secret (sealed) in a short-lived cookie until the first code checks out. */
export async function startTwoFactorAction(): Promise<FormState> {
  await requireCompany();
  (await cookies()).set(SETUP_COOKIE, sealSecret(newSecret()), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/settings/security", maxAge: 900 });
  revalidatePath("/settings/security");
  return { ok: "Scan the code with your authenticator app." };
}

export async function confirmTwoFactorAction(_: FormState, form: FormData): Promise<FormState & { codes?: string[] }> {
  const ctx = await requireCompany();
  const jar = await cookies();
  const sealed = jar.get(SETUP_COOKIE)?.value;
  if (!sealed) return { error: "Setup timed out. Start again." };
  let secret: string;
  try { secret = openSecret(sealed); } catch { return { error: "Setup timed out. Start again." }; }
  const codes = await enableTwoFactor(ctx.user.id, secret, str(form, "code"));
  if (!codes) return { error: "That code didn't match. Check the time on your phone and try the newest code." };
  jar.delete({ name: SETUP_COOKIE, path: "/settings/security" });
  await audit(db, ctx.company.id, ctx.actor, { action: "user.2fa.enable", entityType: "User", entityId: ctx.user.id, summary: "Turned on two-step login" });
  return { ok: "Two-step login is on.", codes };
}

export async function disableTwoFactorAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireCompany();
  if (!(await checkSecondFactor(ctx.user.id, str(form, "code")))) return { error: "Enter a current code from your app (or a recovery code) to turn this off." };
  await disableTwoFactor(ctx.user.id);
  await audit(db, ctx.company.id, ctx.actor, { action: "user.2fa.disable", entityType: "User", entityId: ctx.user.id, summary: "Turned off two-step login" });
  revalidatePath("/settings/security");
  return { ok: "Two-step login is off." };
}

// ---------------------------------------------------------------- CSV import

export type ImportState = (FormState & { preview?: { kind: ListKind; header: string[]; columns: Record<string, number>; rows: ImportRow[] }; text?: string; done?: { imported: number; skipped: number } }) | undefined;

const KINDS: ListKind[] = ["customers", "vendors", "products"];

export async function importAction(_: ImportState, form: FormData): Promise<ImportState> {
  const ctx = await requirePermission("ledger.post");
  const kind = KINDS.find((k) => k === str(form, "kind"));
  if (!kind) return { error: "Choose what to import." };
  let text = str(form, "text");
  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 2_000_000) return { error: "Keep the file under 2 MB." };
    text = await file.text();
  }
  if (!text) return { error: "Choose a CSV file." };
  let columns: Record<string, number> | undefined;
  if (form.has("mapped")) {
    columns = {};
    for (const [k, v] of form.entries()) if (k.startsWith("col_") && String(v) !== "") columns[k.slice(4)] = Number(v);
  }
  try {
    if (str(form, "step") === "import") {
      const done = await runImport(ctx.company.id, ctx.actor, kind, text, columns, str(form, "incomeAccountId") || null);
      revalidatePath(`/${kind === "products" ? "sales/items" : kind === "customers" ? "sales/customers" : "expenses/vendors"}`);
      return { ok: `Imported ${done.imported} ${kind}${done.skipped ? `; skipped ${done.skipped}` : ""}.`, done };
    }
    const preview = await previewImport(ctx.company.id, kind, text, columns);
    return { preview: { kind, ...preview }, text };
  } catch (e) {
    if (e instanceof LedgerError) return { error: e.message, text };
    return toFormError(e);
  }
}

// ---------------------------------------------------------------- email

export async function testEmailAction(_s: FormState, _f: FormData): Promise<FormState> {
  const ctx = await requirePermission("company.manage");
  const body = render({ heading: "Paynora can send email", paragraphs: [`This test was sent from ${ctx.company.name}'s Paynora settings. Invoices, reminders, statements and invites will arrive like this.`] });
  const r = await sendEmail({ companyId: ctx.company.id, kind: "test", to: ctx.user.email, subject: "Paynora test email", ...body, sentById: ctx.user.id, fromName: ctx.company.name });
  revalidatePath("/settings/email");
  return r.status === "FAILED" ? { error: emailOutcome(r, ctx.user.email) } : { ok: emailOutcome(r, ctx.user.email) };
}

export async function replyToAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("company.manage");
  const v = str(form, "replyTo").toLowerCase();
  if (v && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)) return { error: "Enter a valid email address, or leave it blank." };
  await db.company.update({ where: { id: ctx.company.id }, data: { replyToEmail: v || null } });
  revalidatePath("/settings/email");
  return { ok: v ? `Customers' replies will go to ${v}.` : "Replies will go to whoever sent the email." };
}
