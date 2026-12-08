import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { Money, PageHeader } from "@/components/page-header";
import { VoidForm } from "@/components/docs/void-form";
import { dateCell, PaymentDetail, statusCell } from "@/components/docs/payment-detail";
import { voidPaymentAction } from "../../actions";

export default async function PaymentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const p = await db.payment.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { customer: true, depositAccount: true, applications: { include: { invoice: { select: { id: true, number: true } } } } },
  });
  if (!p) notFound();
  return (
    <>
      <Link href="/sales/payments" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Payments</Link>
      <PageHeader title={`Payment from ${p.customer.displayName}`} description={dateCell(p.date)} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div>
          <PaymentDetail
            currency={cur} journalEntryId={p.journalEntryId} created={!!sp.created} voided={!!sp.voided}
            rows={[
              ["Status", statusCell(p.status)],
              ["Customer", <Link key="c" className="text-brand-text hover:underline" href={`/sales/customers/${p.customerId}`}>{p.customer.displayName}</Link>],
              ["Amount", <Money key="a" minor={p.amount} currency={cur} />],
              ["Deposited to", `${p.depositAccount.code} ${p.depositAccount.name}`],
              ["Method", p.method || "—"],
              ["Reference", p.reference || "—"],
              ["Memo", p.memo || "—"],
            ]}
            applied={p.applications.map((a) => ({ id: a.id, href: `/sales/invoices/${a.invoice.id}`, label: `Invoice ${a.invoice.number}`, amount: a.amount }))}
          />
        </div>
        {ctx.can("ledger.post") && p.status === "POSTED" && (
          <aside><VoidForm id={p.id} action={voidPaymentAction} what="payment" note="Voiding reverses the deposit and reopens the invoices it paid." /></aside>
        )}
      </div>
    </>
  );
}
