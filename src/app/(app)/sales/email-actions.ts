"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { appUrl } from "@/lib/app-url";
import { emailOutcome, sendEmail } from "@/lib/email/send";
import { invoiceEmail, statementEmail } from "@/lib/email/documents";
import { customerStatement } from "@/lib/documents/sales-more";
import { setPortal } from "@/lib/portal";
import { LedgerError } from "@/lib/ledger/validate";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Email an invoice (or a reminder about it). Turns on the customer's link if it's off. */
export async function emailInvoiceAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const reminder = str(form, "reminder") === "1";
  try {
    const inv = await db.invoice.findFirst({ where: { id: str(form, "id"), companyId: ctx.company.id }, include: { customer: true } });
    if (!inv || inv.status !== "POSTED") throw new LedgerError("Only posted invoices can be emailed.");
    if (reminder && inv.amountPaid >= inv.total) throw new LedgerError("This invoice is paid; there's nothing to remind about.");
    const to = str(form, "to") || inv.customer.email || "";
    if (!to) throw new LedgerError("Enter the customer's email address.");
    const token = await setPortal(ctx.company.id, ctx.actor, inv.customerId, "on");
    const link = `${await appUrl()}/portal/${token}/invoices/${inv.id}`;
    const mail = invoiceEmail({ company: ctx.company.name, customer: inv.customer.displayName, number: inv.number, total: inv.total, open: inv.total - inv.amountPaid, currency: inv.currency, dueDate: inv.dueDate, link, note: str(form, "note").slice(0, 2000) || undefined, reminder });
    const r = await sendEmail({ companyId: ctx.company.id, kind: reminder ? "reminder" : "invoice", to, ...mail, replyTo: ctx.company.replyToEmail || ctx.user.email, fromName: ctx.company.name, entityType: "invoice", entityId: inv.id, sentById: ctx.user.id });
    if (!inv.customer.email && r.status !== "FAILED") await db.customer.update({ where: { id: inv.customerId }, data: { email: to } });
    revalidatePath(`/sales/invoices/${inv.id}`);
    return r.status === "FAILED" ? { error: emailOutcome(r, to, link) } : { ok: emailOutcome(r, to, link) };
  } catch (e) {
    return toFormError(e);
  }
}

export async function emailStatementAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const customerId = str(form, "id");
    const st = await customerStatement(ctx.company.id, customerId, new Date(Date.UTC(new Date().getUTCFullYear() - 1, new Date().getUTCMonth(), 1)), new Date());
    if (!st) throw new LedgerError("Customer not found.");
    const to = str(form, "to") || st.customer.email || "";
    if (!to) throw new LedgerError("Enter the customer's email address.");
    const token = await setPortal(ctx.company.id, ctx.actor, customerId, "on");
    const link = `${await appUrl()}/portal/${token}/statement`;
    const mail = statementEmail({ company: ctx.company.name, customer: st.customer.displayName, balance: st.closing, currency: st.currency, link, note: str(form, "note").slice(0, 2000) || undefined });
    const r = await sendEmail({ companyId: ctx.company.id, kind: "statement", to, ...mail, replyTo: ctx.company.replyToEmail || ctx.user.email, fromName: ctx.company.name, entityType: "customer", entityId: customerId, sentById: ctx.user.id });
    revalidatePath(`/sales/customers/${customerId}`);
    return r.status === "FAILED" ? { error: emailOutcome(r, to, link) } : { ok: emailOutcome(r, to, link) };
  } catch (e) {
    return toFormError(e);
  }
}

export async function portalAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const mode = (["on", "new", "off"] as const).find((m) => m === str(form, "mode"));
  if (!mode) return { error: "Choose what to do." };
  try {
    const token = await setPortal(ctx.company.id, ctx.actor, str(form, "id"), mode);
    revalidatePath(`/sales/customers/${str(form, "id")}`);
    return { ok: token ? `Customer link ready: ${await appUrl()}/portal/${token}` : "Customer link turned off. The old link no longer works." };
  } catch (e) {
    return toFormError(e);
  }
}
