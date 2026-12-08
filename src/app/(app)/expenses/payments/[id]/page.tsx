import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { Money, PageHeader } from "@/components/page-header";
import { VoidForm } from "@/components/docs/void-form";
import { dateCell, PaymentDetail, statusCell } from "@/components/docs/payment-detail";
import { voidBillPaymentAction } from "../../actions";

export default async function BillPaymentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const p = await db.billPayment.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { vendor: true, paymentAccount: true, applications: { include: { bill: { select: { id: true, billNumber: true, date: true } } } } },
  });
  if (!p) notFound();
  return (
    <>
      <Link href="/expenses/payments" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Bill payments</Link>
      <PageHeader title={`Payment to ${p.vendor.displayName}`} description={dateCell(p.date)} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div>
          <PaymentDetail
            currency={cur} journalEntryId={p.journalEntryId} created={!!sp.created} voided={!!sp.voided}
            rows={[
              ["Status", statusCell(p.status)],
              ["Vendor", <Link key="v" className="text-brand-text hover:underline" href={`/expenses/vendors/${p.vendorId}`}>{p.vendor.displayName}</Link>],
              ["Amount", <Money key="a" minor={p.amount} currency={cur} />],
              ["Paid from", `${p.paymentAccount.code} ${p.paymentAccount.name}`],
              ["Reference", p.reference || "—"],
              ["Memo", p.memo || "—"],
            ]}
            applied={p.applications.map((a) => ({ id: a.id, href: `/expenses/bills/${a.bill.id}`, label: a.bill.billNumber ? `Bill ${a.bill.billNumber}` : `Bill of ${formatDate(a.bill.date)}`, amount: a.amount }))}
          />
        </div>
        {ctx.can("ledger.post") && p.status === "POSTED" && (
          <aside><VoidForm id={p.id} action={voidBillPaymentAction} what="bill payment" note="Voiding puts the money back in the account and reopens the bills it paid." /></aside>
        )}
      </div>
    </>
  );
}
