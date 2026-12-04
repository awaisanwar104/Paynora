"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser, setActiveCompany } from "@/lib/auth";
import { createCompany } from "@/lib/ledger/service";
import { CURRENCIES } from "@/lib/money";
import { INDUSTRIES } from "@/lib/ledger/coa-templates";
import type { FormState } from "@/components/form";
import { keepValues } from "@/lib/keep-values";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your company's name.").max(120),
  legalName: z.string().trim().max(160).optional(),
  industry: z.enum(INDUSTRIES),
  currency: z.enum(CURRENCIES),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
  country: z.string().trim().min(2).max(2),
  taxId: z.string().trim().max(40).optional(),
});

export const createCompanyAction = keepValues(async function createCompanyAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const company = await createCompany(
    { userId: session.user.id, userName: session.user.name },
    { ...parsed.data, legalName: parsed.data.legalName || null, taxId: parsed.data.taxId || null },
  );
  await setActiveCompany(company.id);
  redirect("/dashboard?welcome=1");
});
