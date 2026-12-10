import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { spendFormData } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { SpendForm } from "@/components/docs/spend-form";
import { createRecurringBillAction } from "../../../expenses/doc-actions";

export const metadata = { title: "New recurring bill" };

export default async function Page() {
  const ctx = await requirePermission("ledger.post");
  const data = await spendFormData(ctx.company);
  return (
    <>
      <PageHeader title="New recurring bill" description="Rent, subscriptions and other bills that arrive on a schedule." />
      <SpendForm kind="recurring-bill" action={createRecurringBillAction} {...data} today={todayISO()} defaultTerms={ctx.company.defaultTerms} />
    </>
  );
}
