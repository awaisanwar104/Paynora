import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { salesFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SalesForm } from "@/components/docs/sales-form";
import { createInvoiceAction } from "../../doc-actions";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string; project?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const [data, projects] = await Promise.all([
    salesFormData(ctx.company),
    db.project.findMany({ where: { companyId: ctx.company.id, status: "ACTIVE" }, select: { id: true, name: true, customerId: true }, orderBy: { name: "asc" } }),
  ]);
  const project = projects.find((p) => p.id === sp.project);
  return (
    <>
      <PageHeader title="New invoice" description={`Next number: ${ctx.company.invoicePrefix}${ctx.company.nextInvoiceNumber}`} />
      <SalesForm kind="invoice" action={createInvoiceAction} {...data} projects={projects} projectId={project?.id} today={todayISO()} defaultTerms={ctx.company.defaultTerms}
        customerId={data.customers.some((c) => c.id === sp.customer) ? sp.customer : project?.customerId ?? undefined} />
    </>
  );
}
