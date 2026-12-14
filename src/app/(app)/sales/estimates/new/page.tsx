import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { salesFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SalesForm } from "@/components/docs/sales-form";
import { createEstimateAction } from "../../doc-actions";

export const metadata = { title: "New estimate" };

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const data = await salesFormData(ctx.company);
  return (
    <>
      <PageHeader title="New estimate" description="A quote for the customer. It doesn't touch your books until you turn it into an invoice." />
      <SalesForm kind="estimate" action={createEstimateAction} {...data} today={todayISO()} defaultTerms={ctx.company.defaultTerms} nextNumber={`EST-${ctx.company.nextEstimateNumber}`}
        customerId={data.customers.some((c) => c.id === sp.customer) ? sp.customer : undefined} />
    </>
  );
}
