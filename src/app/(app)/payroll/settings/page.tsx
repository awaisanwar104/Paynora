import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { SettingsForm } from "../forms";
import { settingsOptions } from "../options";

export const metadata = { title: "Payroll settings" };

export default async function PayrollSettingsPage() {
  const ctx = await requirePermission("payroll.manage");
  const s = await db.payrollSettings.findUnique({ where: { companyId: ctx.company.id } });
  if (!s) redirect("/payroll");
  return (
    <div className="max-w-[820px]">
      <PageHeader title="Payroll settings" description="Changes apply to future pay runs." />
      <SettingsForm {...await settingsOptions(ctx.company.id)} current={{ frequency: s.frequency, wagesAccountId: s.wagesAccountId, employerTaxAccountId: s.employerTaxAccountId, liabilityAccountId: s.liabilityAccountId, defaultPayFromId: s.defaultPayFromId }} />
    </div>
  );
}
