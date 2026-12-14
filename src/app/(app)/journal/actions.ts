"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { postJournalEntry, reverseJournalEntry } from "@/lib/ledger/service";
import { parseAmount } from "@/lib/money";
import { parseISODate } from "@/lib/dates";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";

const lineSchema = z.object({
  accountId: z.string(),
  debit: z.string().default(""),
  credit: z.string().default(""),
  description: z.string().max(300).default(""),
  classId: z.string().default(""),
  locationId: z.string().default(""),
});
const schema = z.object({
  date: z.string(),
  memo: z.string().trim().max(500).optional(),
  reference: z.string().trim().max(60).optional(),
  lines: z.array(lineSchema).max(200),
});

export async function postEntryAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get("payload")));
  } catch {
    return { error: "Something went wrong reading the form. Reload and try again." };
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return { error: "Check the entry and try again." };
  const date = parseISODate(parsed.data.date);
  if (!date) return { error: "Enter a valid date." };
  const cur = ctx.company.currency;
  const lines = [];
  for (const [i, l] of parsed.data.lines.entries()) {
    if (!l.accountId && !l.debit && !l.credit) continue;
    try {
      const debit = parseAmount(l.debit, cur) ?? 0n;
      const credit = parseAmount(l.credit, cur) ?? 0n;
      lines.push({ accountId: l.accountId, debit, credit, description: l.description || null, classId: l.classId || null, locationId: l.locationId || null });
    } catch (e) {
      return { error: `Line ${i + 1}: ${(e as Error).message}.` };
    }
  }
  let id: string;
  try {
    const entry = await postJournalEntry(ctx.company.id, ctx.actor, {
      date,
      memo: parsed.data.memo || null,
      reference: parsed.data.reference || null,
      lines,
    });
    id = entry.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/journal");
  redirect(`/journal/${id}?posted=1`);
}

export async function reverseEntryAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = String(form.get("id"));
  const date = parseISODate(String(form.get("date") ?? ""));
  let reversalId: string;
  try {
    const r = await reverseJournalEntry(ctx.company.id, ctx.actor, id, { date: date ?? undefined });
    reversalId = r.id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/journal");
  redirect(`/journal/${reversalId}?reversed=1`);
}
