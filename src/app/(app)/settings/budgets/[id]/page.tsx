import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { budgetFormData } from "@/lib/tracking/budget-form";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { BudgetEditor } from "../../books-forms";
import { deleteBudgetAction } from "../../books-actions";

export const metadata = { title: "Budget" };

export default async function BudgetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requirePermission("accounts.manage");
  const d = await budgetFormData(ctx.company, id);
  if (!d.budget) notFound();
  const b = d.budget;
  return (
    <>
      <PageHeader title={b.name} description={`Fiscal year starting ${b.fiscalYear}`}
        actions={<div className="flex gap-2">
          <Link href={`/reports/budget-vs-actual?budget=${b.id}`} className="pn-btn pn-btn-secondary">Budget vs actual</Link>
          <ActionForm action={deleteBudgetAction} hidden={{ id: b.id }} button="Delete" confirmText={`Delete the budget "${b.name}"?`} className="pn-btn pn-btn-danger" inline />
        </div>} />
      {sp.saved && <p role="status" className="mb-4 text-[13px] text-success">Budget saved.</p>}
      <BudgetEditor id={b.id} name={b.name} fiscalYear={b.fiscalYear} classId={b.classId ?? ""} locationId={b.locationId ?? ""} accounts={d.accounts} months={d.months} amounts={d.amounts} classes={d.classes} locations={d.locations} years={d.years} />
    </>
  );
}
