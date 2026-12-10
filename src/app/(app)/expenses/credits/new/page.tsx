import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { spendFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SpendForm } from "@/components/docs/spend-form";
import { createVendorCreditAction } from "../../doc-actions";

export const metadata = { title: "New vendor credit" };

export default async function Page({ searchParams }: { searchParams: Promise<{ vendor?: string; project?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const [data, projects] = await Promise.all([
    spendFormData(ctx.company),
    db.project.findMany({ where: { companyId: ctx.company.id, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }).then((ps) => ps.map((p) => ({ id: p.id, label: p.name }))),
  ]);
  return (
    <>
      <PageHeader title="New vendor credit" description="A credit a vendor gave you: for returns, refunds due or overcharges." />
      <SpendForm kind="vendor-credit" action={createVendorCreditAction} {...data} projects={projects} projectId={projects.some((p) => p.id === sp.project) ? sp.project : undefined}
        today={todayISO()} defaultTerms={ctx.company.defaultTerms} vendorId={data.vendors.some((v) => v.id === sp.vendor) ? sp.vendor : undefined} />
    </>
  );
}
