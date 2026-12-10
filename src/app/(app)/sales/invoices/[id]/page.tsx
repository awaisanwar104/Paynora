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
import { formatFxRate, toHome } from "@/lib/fx";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const inv = await db.invoice.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { ...invoiceInclude, applications: { include: { payment: { select: { id: true, date: true, status: true, method: true } } } } },
  });
  if (!inv) notFound();
  const cur = inv.currency;
  const home = ctx.company.currency;
  const credits = inv.status === "POSTED" && inv.amountPaid < inv.total
    ? await db.creditNote.findMany({ where: { companyId: ctx.company.id, customerId: inv.customerId, status: "POSTED" }, select: { id: true, number: true, total: true, amountUsed: true } }).then((xs) => xs.filter((c) => c.amountUsed < c.total))
    : [];
  const applied = await db.creditApplication.findMany({ where: { invoiceId: inv.id }, include: { creditNote: { select: { id: true, number: true } } } });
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
            {cur !== home && <p className="mt-1 text-[13px] text-muted">In {cur}, posted at 1 {cur} = {formatFxRate(inv.fxRate)} {home}: <Money minor={inv.homeTotal} currency={home} /> receivable.</p>}
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-[14px]">
              <dt className="font-medium">Receivable (debit)</dt><dd className="text-right font-medium"><Money minor={inv.homeTotal} currency={home} /></dd>
              {[...inv.lines.reduce((acc, l) => {
                const k = `${l.account.code} ${l.account.name}`;
                return acc.set(k, (acc.get(k) ?? 0n) + l.amount);
              }, new Map<string, bigint>())].map(([name, amt]) => (
                <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd className="text-right"><Money minor={toHome(amt, inv.fxRate, cur, home)} currency={home} /></dd></div>
              ))}
              {inv.taxTotal > 0n && <><dt className="text-muted">Sales tax owed</dt><dd className="text-right"><Money minor={toHome(inv.taxTotal, inv.fxRate, cur, home)} currency={home} /></dd></>}
            </dl>
            <Link href={`/journal/${inv.journalEntryId}`} className="mt-4 inline-block text-[13px] text-brand-text underline">View journal entry</Link>
          </section>
          {(credits.length > 0 || applied.length > 0) && (
            <section className="pn-card p-5 text-[14px]">
              <h2 className="text-[16px]">Credits</h2>
              <ul className="mt-2 grid gap-1.5">
                {applied.map((a) => <li key={a.id} className="flex justify-between gap-3"><Link className="text-brand-text hover:underline" href={`/sales/credits/${a.creditNote.id}`}>Credit note {a.creditNote.number}</Link><Money minor={a.amount} currency={cur} /></li>)}
              </ul>
              {credits.length > 0 && <p className="mt-2 text-muted">This customer has unused credit: {credits.map((c, i) => <span key={c.id}>{i > 0 && ", "}<Link className="text-brand-text underline" href={`/sales/credits/${c.id}`}>{c.number}</Link></span>)}. Open it to apply it here.</p>}
            </section>
          )}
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
              ? <p className="pn-card p-5 text-[13px] text-muted">To void this invoice, first void the payments and remove the credits applied to it.</p>
              : <VoidForm id={inv.id} action={voidInvoiceAction} what="invoice" />
          )}
        </aside>
      </div>
    </>
  );
}
