"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/form";
import { isReportKind } from "@/lib/reports/build";

const KEYS = ["preset", "from", "to", "asOf", "columns", "account"] as const;

export async function saveReportAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.view");
  const name = z.string().trim().min(1).max(80).safeParse(form.get("name"));
  if (!name.success) return { error: "Give the report a name." };
  const kind = String(form.get("kind"));
  if (!isReportKind(kind)) return { error: "Unknown report." };
  const params = Object.fromEntries(KEYS.map((k) => [k, String(form.get(k) ?? "")]).filter(([, v]) => v));
  const saved = await db.savedReport.upsert({
    where: { companyId_name: { companyId: ctx.company.id, name: name.data } },
    create: { companyId: ctx.company.id, name: name.data, kind, params, createdById: ctx.user.id },
    update: { kind, params },
  });
  await audit(db, ctx.company.id, ctx.actor, { action: "report.save", entityType: "SavedReport", entityId: saved.id, summary: `Saved report "${saved.name}"` });
  revalidatePath("/reports");
  return { ok: `Saved as "${saved.name}". Find it on the Reports page.` };
}

export async function deleteSavedReportAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.view");
  const r = await db.savedReport.findFirst({ where: { id: String(form.get("id")), companyId: ctx.company.id } });
  if (!r) return { error: "Not found." };
  await db.savedReport.delete({ where: { id: r.id } });
  await audit(db, ctx.company.id, ctx.actor, { action: "report.delete", entityType: "SavedReport", entityId: r.id, summary: `Deleted saved report "${r.name}"` });
  revalidatePath("/reports");
  return { ok: "Deleted." };
}
