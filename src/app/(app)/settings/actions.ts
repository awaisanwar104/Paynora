"use server";
import { appUrl } from "@/lib/app-url";
import { emailOutcome, sendEmail } from "@/lib/email/send";
import { render } from "@/lib/email/templates";
import { makeResetLinkFor } from "@/lib/password-reset";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { CURRENCIES } from "@/lib/money";
import { parseISODate } from "@/lib/dates";
import { toFormError } from "@/lib/action-error";
import { changeRole, inviteMember, removeMember, revokeInvite, setLockDate, updateCompanySettings } from "@/lib/team";
import type { FormState } from "@/components/form";
import { keepValues } from "@/lib/keep-values";

const roles = z.enum(["OWNER", "ADMIN", "ACCOUNTANT", "STANDARD", "READ_ONLY"]);

const companySchema = z.object({
  name: z.string().trim().min(2, "Enter your company's name.").max(120),
  legalName: z.string().trim().max(160).optional(),
  taxId: z.string().trim().max(40).optional(),
  currency: z.enum(CURRENCIES),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
});

export const updateCompanyAction = keepValues(async function updateCompanyAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("company.manage");
  const p = companySchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  try {
    await updateCompanySettings(ctx.company.id, ctx.actor, { ...p.data, legalName: p.data.legalName || null, taxId: p.data.taxId || null });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/", "layout");
  return { ok: "Company settings saved." };
});

export async function lockDateAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("books.close");
  const clear = form.get("clear") === "1";
  const date = parseISODate(String(form.get("lockDate") ?? ""));
  if (!clear && !date) return { error: "Choose a date to close the books through." };
  await setLockDate(ctx.company.id, ctx.actor, clear ? null : date);
  revalidatePath("/settings");
  return { ok: clear ? "Books unlocked." : `Books closed through ${String(form.get("lockDate"))}.` };
}

export const inviteAction = keepValues(async function inviteAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("team.manage");
  const p = z.object({ email: z.string().trim().email("Enter a valid email address."), role: roles }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  try {
    const r = await inviteMember(ctx.company.id, ctx.actor, ctx.role, p.data.email, p.data.role);
    revalidatePath("/settings/team");
    const base = await appUrl();
    const link = r.added ? `${base}/login` : `${base}/signup?email=${encodeURIComponent(p.data.email)}`;
    const body = render({
      heading: r.added ? `You've been added to ${ctx.company.name}` : `${ctx.user.name} invited you to ${ctx.company.name}`,
      paragraphs: [
        r.added ? `${ctx.user.name} added you to ${ctx.company.name} on Paynora. Log in and pick it from your companies.` : `${ctx.user.name} invited you to work on the books of ${ctx.company.name} in Paynora.`,
        ...(r.added ? [] : [`Create your account with this email address (${p.data.email}) and you'll join automatically.`]),
      ],
      button: { label: r.added ? "Log in" : "Create your account", url: link },
    });
    const sent = await sendEmail({ companyId: ctx.company.id, kind: "invite", to: p.data.email, subject: r.added ? `You've been added to ${ctx.company.name} on Paynora` : `Join ${ctx.company.name} on Paynora`, ...body, replyTo: ctx.user.email, fromName: ctx.company.name, sentById: ctx.user.id });
    const lead = r.added ? `${p.data.email} already has a Paynora account, so they've been added.` : `Invite saved. When ${p.data.email} signs up with this email, they'll join automatically.`;
    return { ok: `${lead} ${emailOutcome(sent, p.data.email, link)}` };
  } catch (e) {
    return toFormError(e);
  }
});

export async function resetLinkAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("team.manage");
  try {
    const r = await makeResetLinkFor(ctx.company.id, ctx.actor, ctx.role, String(form.get("id")));
    return { ok: `Send this link to ${r.email}. It works once, for one hour: ${await appUrl()}/reset-password?token=${r.token}` };
  } catch (e) {
    return toFormError(e);
  }
}

export async function roleAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("team.manage");
  const role = roles.safeParse(form.get("role"));
  if (!role.success) return { error: "Choose a role." };
  try {
    await changeRole(ctx.company.id, ctx.actor, ctx.role, String(form.get("id")), role.data);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/team");
  return { ok: "Role updated." };
}

export async function removeAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("team.manage");
  try {
    await removeMember(ctx.company.id, ctx.actor, ctx.role, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/team");
  return { ok: "Removed from the team." };
}

export async function revokeAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("team.manage");
  try {
    await revokeInvite(ctx.company.id, ctx.actor, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/team");
  return { ok: "Invite cancelled." };
}
