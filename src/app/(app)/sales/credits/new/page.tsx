import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { salesFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SalesForm } from "@/components/docs/sales-form";
import { createCreditNoteAction } from "../../doc-actions";

export const metadata = { title: "New credit note" };

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const data = await salesFormData(ctx.company);
  return (
    <>
      <PageHeader title="New credit note" description="Money you owe a customer back: for returns, discounts or mistakes." />
      <SalesForm kind="credit" action={createCreditNoteAction} {...data} today={todayISO()} defaultTerms={ctx.company.defaultTerms} nextNumber={`CN-${ctx.company.nextCreditNoteNumber}`}
        customerId={data.customers.some((c) => c.id === sp.customer) ? sp.customer : undefined} />
    </>
  );
}
