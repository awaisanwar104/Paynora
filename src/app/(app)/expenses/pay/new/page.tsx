import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { PAYMENT_DETAIL_TYPES } from "@/lib/documents/service";
import { moneyAccounts, openBills } from "@/lib/documents/queries";
import { PageHeader } from "@/components/page-header";
import { ApplyForm } from "@/components/docs/apply-form";
import { payBillsAction } from "../../actions";

export const metadata = { title: "Pay bills" };

export default async function PayBillsPage({ searchParams }: { searchParams: Promise<{ vendor?: string; bill?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const companyId = ctx.company.id;
  const vendors = await db.vendor.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } });
  const vendorId = vendors.some((v) => v.id === sp.vendor) ? sp.vendor : undefined;
  const [docs, accounts] = await Promise.all([
    vendorId ? openBills(companyId, vendorId, ctx.company.currency) : Promise.resolve([]),
    moneyAccounts(companyId, PAYMENT_DETAIL_TYPES),
  ]);
  return (
    <>
      <PageHeader title="Pay bills" description="Record a payment to a vendor and apply it to their open bills." />
      <ApplyForm key={vendorId ?? "none"} kind="billpayment" parties={vendors} partyId={vendorId} docs={docs} accounts={accounts} currency={ctx.company.currency} today={todayISO()} preselect={sp.bill} action={payBillsAction} />
    </>
  );
}
