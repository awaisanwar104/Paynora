import { requirePermission } from "@/lib/auth";
import { latestRates } from "@/lib/currencies/service";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { DEPOSIT_DETAIL_TYPES } from "@/lib/documents/service";
import { moneyAccounts, openInvoices } from "@/lib/documents/queries";
import { PageHeader } from "@/components/page-header";
import { ApplyForm } from "@/components/docs/apply-form";
import { receivePaymentAction } from "../../actions";

export const metadata = { title: "Receive payment" };

export default async function ReceivePaymentPage({ searchParams }: { searchParams: Promise<{ customer?: string; invoice?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const companyId = ctx.company.id;
  const customers = await db.customer.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true, currency: true }, orderBy: { displayName: "asc" } });
  const customerId = customers.some((c) => c.id === sp.customer) ? sp.customer : undefined;
  const cur = customers.find((c) => c.id === customerId)?.currency ?? ctx.company.currency;
  const [docs, accounts, savedRates] = await Promise.all([
    customerId ? openInvoices(companyId, customerId, cur) : Promise.resolve([]),
    moneyAccounts(companyId, DEPOSIT_DETAIL_TYPES),
    latestRates(companyId),
  ]);
  return (
    <>
      <PageHeader title="Receive payment" description="Record money a customer paid you and apply it to their invoices." />
      <ApplyForm key={customerId ?? "none"} kind="payment" parties={customers} partyId={customerId} docs={docs} accounts={accounts} currency={cur} home={ctx.company.currency} savedRates={savedRates} today={todayISO()} preselect={sp.invoice} action={receivePaymentAction} />
    </>
  );
}
