import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { PAYMENT_DETAIL_TYPES } from "@/lib/documents/service";
import { moneyAccounts, spendAccounts } from "@/lib/documents/queries";
import { PageHeader } from "@/components/page-header";
import { SpendForm } from "@/components/docs/spend-form";
import { createExpenseAction } from "../../actions";

export const metadata = { title: "New expense" };

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ vendor?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const companyId = ctx.company.id;
  const [vendors, categories, payAccounts] = await Promise.all([
    db.vendor.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true, terms: true }, orderBy: { displayName: "asc" } }),
    spendAccounts(companyId),
    moneyAccounts(companyId, PAYMENT_DETAIL_TYPES),
  ]);
  return (
    <>
      <PageHeader title="New expense" description="Something you already paid for, by card, cash or bank transfer." />
      <SpendForm kind="expense" vendors={vendors} categories={categories} payAccounts={payAccounts} currency={ctx.company.currency} today={todayISO()} defaultTerms={ctx.company.defaultTerms}
        vendorId={vendors.some((v) => v.id === sp.vendor) ? sp.vendor : undefined} action={createExpenseAction} />
    </>
  );
}
