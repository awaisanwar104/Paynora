import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatFxRate } from "@/lib/fx";
import { loadDocView } from "@/lib/documents/views";
import { moneyAccounts } from "@/lib/documents/queries";
import { DEPOSIT_DETAIL_TYPES } from "@/lib/documents/shared";
import { Money, PageHeader } from "@/components/page-header";
import { InvoiceDocument } from "@/components/docs/invoice-document";
import { VoidForm } from "@/components/docs/void-form";
import { ActionForm } from "@/components/docs/action-form";
import { applyCreditNoteAction, refundCreditNoteAction, removeCreditApplicationAction, voidCreditNoteAction, voidRefundAction } from "../../doc-actions";
import { Attachments } from "@/components/attachments/attachments";

export default async function CreditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cn = await db.creditNote.findFirst({
    where: { id, companyId: ctx.company.id },
    include: {
      customer: { select: { id: true, displayName: true } },
      applications: { include: { invoice: { select: { id: true, number: true } } }, orderBy: { date: "asc" } },
      refunds: { include: { account: { select: { name: true } } }, orderBy: { date: "asc" } },
    },
  });
  const view = await loadDocView(ctx.company.id, "credit", id);
  if (!cn || !view) notFound();
  const cur = cn.currency;
  const left = cn.total - cn.amountUsed;
  const canPost = ctx.can("ledger.post") && cn.status === "POSTED";
  const [openInvoices, banks] = canPost && left > 0n ? await Promise.all([
    db.invoice.findMany({ where: { companyId: ctx.company.id, customerId: cn.customerId, status: "POSTED" }, orderBy: [{ dueDate: "asc" }] }).then((xs) => xs.filter((i) => i.amountPaid < i.total)),
    moneyAccounts(ctx.company.id, DEPOSIT_DETAIL_TYPES),
  ]) : [[], []];
  const m = (v: bigint) => formatAmount(v, cur);
  return (
    <>
      <Link href="/sales/credits" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Credit notes</Link>
      <PageHeader title={`Credit note ${cn.number}`} description={<span>{cn.customer.displayName} · <span className="font-medium">{m(left)} {cur}</span> unused</span>}
        actions={<Link href={`/print/credit/${cn.id}`} target="_blank" className="pn-btn pn-btn-secondary">Print or save PDF</Link>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Credit note saved. Apply it to an invoice or refund it below.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Credit note voided.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="pn-card overflow-hidden"><InvoiceDocument inv={view.doc} company={ctx.company} currency={cur} look={view.look} /></div>
        <aside className="grid content-start gap-6">
          {cur !== ctx.company.currency && <p className="pn-card p-5 text-[13px] text-muted">Posted at 1 {cur} = {formatFxRate(cn.fxRate)} {ctx.company.currency}: <Money minor={cn.homeTotal} currency={ctx.company.currency} /> in your books.</p>}
          {openInvoices.length > 0 && (
            <section className="pn-card p-5">
              <h2 className="mb-3 text-[16px]">Apply to invoices</h2>
              <ActionForm action={applyCreditNoteAction} hidden={{ id: cn.id, currency: cur }} button="Apply credit" className="pn-btn pn-btn-primary">
                <div><label className="pn-label" htmlFor="adate">Date</label><input className="pn-input" type="date" id="adate" name="date" defaultValue={todayISO()} /></div>
                {openInvoices.map((i) => (
                  <div key={i.id} className="grid grid-cols-[1fr_130px] items-center gap-3">
                    <label htmlFor={`amt_${i.id}`} className="text-[14px]">{i.number} <span className="text-muted">· {m(i.total - i.amountPaid)} open</span></label>
                    <input className="pn-input text-right" id={`amt_${i.id}`} name={`amt_${i.id}`} inputMode="decimal" placeholder="0.00" />
                  </div>
                ))}
                <p className="pn-hint">Up to {m(left)} {cur} in total.</p>
              </ActionForm>
            </section>
          )}
          {canPost && left > 0n && (
            <section className="pn-card p-5">
              <h2 className="mb-3 text-[16px]">Refund to the customer</h2>
              <ActionForm action={refundCreditNoteAction} hidden={{ id: cn.id, currency: cur }} button="Record refund">
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="pn-label" htmlFor="rdate">Date</label><input className="pn-input" type="date" id="rdate" name="date" defaultValue={todayISO()} /></div>
                  <div><label className="pn-label" htmlFor="ramount">Amount ({cur})</label><input className="pn-input text-right" id="ramount" name="amount" defaultValue={m(left)} /></div>
                </div>
                <div><label className="pn-label" htmlFor="raccount">Paid from</label><select className="pn-input" id="raccount" name="accountId">{banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></div>
                {cur !== ctx.company.currency && <div><label className="pn-label" htmlFor="rfx">Exchange rate ({ctx.company.currency} for 1 {cur})</label><input className="pn-input" id="rfx" name="fxRate" placeholder="Blank uses the saved rate" /></div>}
                <div><label className="pn-label" htmlFor="rref">Reference <span className="font-normal text-muted">(optional)</span></label><input className="pn-input" id="rref" name="reference" /></div>
              </ActionForm>
            </section>
          )}
          {(cn.applications.length > 0 || cn.refunds.length > 0) && (
            <section className="pn-card p-5">
              <h2 className="text-[16px]">Where it went</h2>
              <ul className="mt-3 grid gap-3 text-[14px]">
                {cn.applications.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{formatDate(a.date)} · <Link className="text-brand-text underline" href={`/sales/invoices/${a.invoice.id}`}>Invoice {a.invoice.number}</Link></span>
                    <span className="flex items-center gap-2"><Money minor={a.amount} currency={cur} />{ctx.can("ledger.post") && <ActionForm inline action={removeCreditApplicationAction} hidden={{ id: a.id }} button="Remove" className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Take this credit off the invoice?" />}</span>
                  </li>
                ))}
                {cn.refunds.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center justify-between gap-2 ${r.status === "VOID" ? "opacity-60" : ""}`}>
                    <span>{formatDate(r.date)} · Refund from {r.account.name}{r.status === "VOID" ? " (void)" : ""}</span>
                    <span className="flex items-center gap-2"><Money minor={r.amount} currency={cur} />{ctx.can("ledger.post") && r.status === "POSTED" && <ActionForm inline action={voidRefundAction} hidden={{ id: r.id }} button="Void" className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Void this refund?" />}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {canPost && (cn.amountUsed === 0n
            ? <VoidForm id={cn.id} action={voidCreditNoteAction} what="credit note" />
            : <p className="pn-card p-5 text-[13px] text-muted">To void this credit note, first remove what was applied and void any refunds.</p>)}
          <Attachments companyId={ctx.company.id} kind="credit" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
