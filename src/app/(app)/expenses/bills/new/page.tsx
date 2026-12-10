import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { spendAccounts } from "@/lib/documents/queries";
import { PageHeader } from "@/components/page-header";
import { SpendForm } from "@/components/docs/spend-form";
import { createBillAction } from "../../actions";

export const metadata = { title: "New bill" };

export default async function NewBillPage({ searchParams }: { searchParams: Promise<{ vendor?: string; project?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const companyId = ctx.company.id;
  const projects = (await db.project.findMany({ where: { companyId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } })).map((p) => ({ id: p.id, label: p.name }));
  const [vendors, categories] = await Promise.all([
    db.vendor.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true, terms: true }, orderBy: { displayName: "asc" } }),
    spendAccounts(companyId),
  ]);
  return (
    <>
      <PageHeader title="New bill" description="Record a bill a vendor sent you. Pay it later from Pay bills." />
      <SpendForm projects={projects} projectId={projects.some((p) => p.id === sp.project) ? sp.project : undefined} kind="bill" vendors={vendors} categories={categories} currency={ctx.company.currency} today={todayISO()} defaultTerms={ctx.company.defaultTerms}
        vendorId={vendors.some((v) => v.id === sp.vendor) ? sp.vendor : undefined} action={createBillAction} />
    </>
  );
}
