"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { deleteRecurring, runDue, saveRecurring, setRecurringActive } from "@/lib/recurring/service";
import { scheduleOf } from "@/lib/recurring/form";
import { amountOf, readPayload } from "@/lib/documents/forms";
import { LedgerError } from "@/lib/ledger/validate";

const journalPayload = z.object({
  date: z.string(), memo: z.string().max(500).default(""), reference: z.string().max(60).default(""),
  name: z.string().max(100).default(""), every: z.string().default("1"), unit: z.string().default("MONTH"), endDate: z.string().default(""), remaining: z.string().default(""),
  lines: z.array(z.object({ accountId: z.string(), debit: z.string().default(""), credit: z.string().default(""), description: z.string().max(300).default(""), classId: z.string().default(""), locationId: z.string().default("") })).max(100),
});

export async function createRecurringJournalAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const p = readPayload(form, journalPayload);
    const cur = ctx.company.currency;
    const lines = p.lines.filter((l) => l.accountId || l.debit || l.credit).map((l, i) => ({
      accountId: l.accountId, debit: String(amountOf(l.debit, cur, `Line ${i + 1}`)), credit: String(amountOf(l.credit, cur, `Line ${i + 1}`)),
      description: l.description, classId: l.classId, locationId: l.locationId,
    }));
    const d = lines.reduce((s, l) => s + BigInt(l.debit), 0n), c = lines.reduce((s, l) => s + BigInt(l.credit), 0n);
    if (d !== c || d === 0n) throw new LedgerError("Debits and credits must be equal.");
    await saveRecurring(ctx.company.id, ctx.actor, { ...scheduleOf(p), kind: "JOURNAL", payload: { memo: p.memo, reference: p.reference, lines } });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/recurring");
  redirect("/recurring?created=1");
}

export async function setRecurringActiveAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const on = form.get("active") === "1";
  try {
    await setRecurringActive(ctx.company.id, ctx.actor, String(form.get("id")), on);
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/recurring");
  return { ok: on ? "Resumed." : "Paused." };
}

export async function deleteRecurringAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await deleteRecurring(ctx.company.id, ctx.actor, String(form.get("id")));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/recurring");
  return { ok: "Deleted." };
}

export async function runDueAction(_s: FormState, _f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const r = await runDue(new Date(), ctx.company.id);
    revalidatePath("/recurring");
    if (r.failed.length) return { error: `Created ${r.created}. Paused: ${r.failed.map((f) => `${f.name} (${f.error})`).join("; ")}.` };
    return { ok: r.created ? `Created ${r.created} document${r.created === 1 ? "" : "s"}.` : "Nothing was due." };
  } catch (e) {
    return toFormError(e);
  }
}
