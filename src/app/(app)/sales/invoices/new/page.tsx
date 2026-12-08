import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { InvoiceForm } from "./invoice-form";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string; project?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const companyId = ctx.company.id;
  const [customers, items, rates, income, projects] = await Promise.all([
    db.customer.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true, terms: true }, orderBy: { displayName: "asc" } }),
    db.item.findMany({ where: { companyId, isActive: true }, orderBy: { name: "asc" } }),
    db.taxRate.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true, rateBps: true }, orderBy: { name: "asc" } }),
    db.account.findMany({ where: { companyId, isActive: true, type: "INCOME" }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    db.project.findMany({ where: { companyId, status: "ACTIVE" }, select: { id: true, name: true, customerId: true }, orderBy: { name: "asc" } }),
  ]);
  const project = projects.find((p) => p.id === sp.project);
  return (
    <>
      <PageHeader title="New invoice" description={`Next number: ${ctx.company.invoicePrefix}${ctx.company.nextInvoiceNumber}`} />
      <InvoiceForm
        customers={customers}
        items={items.map((i) => ({ id: i.id, name: i.name, description: i.description, taxable: i.taxable, price: i.salesPrice != null ? formatAmount(i.salesPrice, ctx.company.currency) : "" }))}
        rates={rates}
        income={income.map((a) => ({ id: a.id, label: `${a.code} ${a.name}` }))}
        currency={ctx.company.currency}
        today={todayISO()}
        defaultTerms={ctx.company.defaultTerms}
        projects={projects}
        projectId={project?.id}
        customerId={customers.some((c) => c.id === sp.customer) ? sp.customer : project?.customerId ?? undefined}
      />
    </>
  );
}
