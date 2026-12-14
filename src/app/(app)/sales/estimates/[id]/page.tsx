import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { loadDocView } from "@/lib/documents/views";
import { PageHeader } from "@/components/page-header";
import { InvoiceDocument } from "@/components/docs/invoice-document";
import { ActionForm } from "@/components/docs/action-form";
import { estimateStatusAction, invoiceEstimateAction } from "../../doc-actions";
import { EstimateBadge } from "../badge";
import { Attachments } from "@/components/attachments/attachments";

export default async function EstimatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const est = await db.estimate.findFirst({ where: { id, companyId: ctx.company.id }, include: { customer: { select: { displayName: true } }, invoice: { select: { id: true, number: true } } } });
  const view = await loadDocView(ctx.company.id, "estimate", id);
  if (!est || !view) notFound();
  const canPost = ctx.can("ledger.post");
  return (
    <>
      <Link href="/sales/estimates" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Estimates</Link>
      <PageHeader title={`Estimate ${est.number}`} description={<span className="flex items-center gap-2"><EstimateBadge status={est.status} /> {est.customer.displayName}</span>}
        actions={<Link href={`/print/estimate/${est.id}`} target="_blank" className="pn-btn pn-btn-secondary">Print or save PDF</Link>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Estimate saved. It doesn&apos;t affect your books until you invoice it.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="pn-card overflow-hidden"><InvoiceDocument inv={view.doc} company={ctx.company} currency={view.currency} look={view.look} /></div>
        <aside className="grid content-start gap-6">
          {est.invoice ? (
            <section className="pn-card p-5">
              <h2 className="text-[16px]">Invoiced</h2>
              <p className="mt-2 text-[14px]">Turned into <Link className="text-brand-text underline" href={`/sales/invoices/${est.invoice.id}`}>invoice {est.invoice.number}</Link>.</p>
            </section>
          ) : canPost && (
            <>
              {est.status !== "DECLINED" && (
                <section className="pn-card p-5">
                  <h2 className="mb-3 text-[16px]">Turn into an invoice</h2>
                  <ActionForm action={invoiceEstimateAction} hidden={{ id: est.id }} button="Create invoice" className="pn-btn pn-btn-primary">
                    <div><label className="pn-label" htmlFor="date">Invoice date</label><input className="pn-input" type="date" id="date" name="date" defaultValue={todayISO()} /></div>
                  </ActionForm>
                </section>
              )}
              <section className="pn-card grid gap-3 p-5">
                <h2 className="text-[16px]">Customer&apos;s answer</h2>
                <div className="flex flex-wrap gap-2">
                  {est.status !== "ACCEPTED" && <ActionForm inline action={estimateStatusAction} hidden={{ id: est.id, status: "ACCEPTED" }} button="Accepted" />}
                  {est.status !== "DECLINED" && <ActionForm inline action={estimateStatusAction} hidden={{ id: est.id, status: "DECLINED" }} button="Declined" />}
                  {est.status !== "PENDING" && <ActionForm inline action={estimateStatusAction} hidden={{ id: est.id, status: "PENDING" }} button="Back to pending" />}
                </div>
              </section>
            </>
          )}
          <Attachments companyId={ctx.company.id} kind="estimate" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
