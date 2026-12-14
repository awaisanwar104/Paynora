import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { salesFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SalesForm } from "@/components/docs/sales-form";
import { createSalesReceiptAction } from "../../doc-actions";

export const metadata = { title: "New sales receipt" };

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const data = await salesFormData(ctx.company);
  return (
    <>
      <PageHeader title="New sales receipt" description="A sale paid on the spot: no invoice, the money goes straight into your account." />
      <SalesForm kind="receipt" action={createSalesReceiptAction} {...data} today={todayISO()} defaultTerms={ctx.company.defaultTerms} nextNumber={`SR-${ctx.company.nextReceiptNumber}`}
        customerId={data.customers.some((c) => c.id === sp.customer) ? sp.customer : undefined} />
    </>
  );
}
