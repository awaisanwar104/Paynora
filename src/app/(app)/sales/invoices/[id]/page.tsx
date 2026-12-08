import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { docState } from "@/lib/documents/calc";
import { Money, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/docs/status";
import { VoidForm } from "@/components/docs/void-form";
import { InvoiceDocument, invoiceInclude } from "@/components/docs/invoice-document";
import { voidInvoiceAction } from "../../actions";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const inv = await db.invoice.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { ...invoiceInclude, applications: { include: { payment: { select: { id: true, date: true, status: true, method: true } } } } },
  });
  if (!inv) notFound();
  const state = docState(inv, new Date());
  const open = state !== "VOID" && state !== "PAID";
  const canPost = ctx.can("ledger.post");
  const payments = inv.applications.filter((a) => a.payment.status === "POSTED");
  return (
    <>
      <Link href="/sales" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Invoices</Link>
      <PageHeader
        title={`Invoice ${inv.number}`}
        description={<span className="flex items-center gap-2"><StatusBadge state={state} /> {inv.customer.displayName}</span>}
        actions={
          <>
            <Link href={`/print/invoice/${inv.id}`} target="_blank" className="pn-btn pn-btn-secondary">Print or save PDF</Link>
            {canPost && open && <Link href={`/sales/payments/new?customer=${inv.customerId}&invoice=${inv.id}`} className="pn-btn pn-btn-primary">Receive payment</Link>}
          </>
        }
      />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Invoice saved and posted to your books.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Invoice voided. A reversing entry was posted.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="pn-card overflow-hidden"><InvoiceDocument inv={inv} company={ctx.company} currency={cur} /></div>
        <aside className="grid content-start gap-6">
          <section className="pn-card p-5">
            <h2 className="text-[16px]">In your books</h2>
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-[14px]">
              <dt className="font-medium">Receivable (debit)</dt><dd className="text-right font-medium"><Money minor={inv.total} currency={cur} /></dd>
              {[...inv.lines.reduce((acc, l) => {
                const k = `${l.account.code} ${l.account.name}`;
                return acc.set(k, (acc.get(k) ?? 0n) + l.amount);
              }, new Map<string, bigint>())].map(([name, amt]) => (
                <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd className="text-right"><Money minor={amt} currency={cur} /></dd></div>
              ))}
              {inv.taxTotal > 0n && <><dt className="text-muted">Sales tax owed</dt><dd className="text-right"><Money minor={inv.taxTotal} currency={cur} /></dd></>}
            </dl>
            <Link href={`/journal/${inv.journalEntryId}`} className="mt-4 inline-block text-[13px] text-brand-text underline">View journal entry</Link>
          </section>
          <section className="pn-card p-5">
            <h2 className="text-[16px]">Payments</h2>
            {payments.length === 0 ? <p className="mt-2 text-[14px] text-muted">None yet.</p> : (
              <ul className="mt-3 grid gap-2 text-[14px]">
                {payments.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <Link className="text-brand-text hover:underline" href={`/sales/payments/${a.payment.id}`}>{formatDate(a.payment.date)}{a.payment.method ? ` · ${a.payment.method}` : ""}</Link>
                    <Money minor={a.amount} currency={cur} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          {canPost && inv.status === "POSTED" && (
            inv.amountPaid > 0n
              ? <p className="pn-card p-5 text-[13px] text-muted">To void this invoice, first void the payments applied to it.</p>
              : <VoidForm id={inv.id} action={voidInvoiceAction} what="invoice" />
          )}
        </aside>
      </div>
    </>
  );
}
