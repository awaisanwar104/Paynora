import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { spendFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SpendForm } from "@/components/docs/spend-form";
import { createExpenseAction } from "../../doc-actions";

export const metadata = { title: "New expense" };

export default async function Page({ searchParams }: { searchParams: Promise<{ vendor?: string; project?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const [data, projects] = await Promise.all([
    spendFormData(ctx.company),
    db.project.findMany({ where: { companyId: ctx.company.id, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }).then((ps) => ps.map((p) => ({ id: p.id, label: p.name }))),
  ]);
  return (
    <>
      <PageHeader title="New expense" description="Record something you already paid for." />
      <SpendForm kind="expense" action={createExpenseAction} {...data} projects={projects} projectId={projects.some((p) => p.id === sp.project) ? sp.project : undefined}
        today={todayISO()} defaultTerms={ctx.company.defaultTerms} vendorId={data.vendors.some((v) => v.id === sp.vendor) ? sp.vendor : undefined} />
    </>
  );
}
