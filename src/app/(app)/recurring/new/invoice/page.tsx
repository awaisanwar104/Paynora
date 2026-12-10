import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { salesFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SalesForm } from "@/components/docs/sales-form";
import { createRecurringInvoiceAction } from "../../../sales/doc-actions";

export const metadata = { title: "New recurring invoice" };

export default async function Page() {
  const ctx = await requirePermission("ledger.post");
  const data = await salesFormData(ctx.company);
  return (
    <>
      <PageHeader title="New recurring invoice" description="The first invoice is created on the start date, then on every repeat." />
      <SalesForm kind="recurring" action={createRecurringInvoiceAction} {...data} today={todayISO()} defaultTerms={ctx.company.defaultTerms} />
    </>
  );
}
