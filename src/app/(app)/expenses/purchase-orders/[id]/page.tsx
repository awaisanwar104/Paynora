import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { loadDocView } from "@/lib/documents/views";
import { PageHeader } from "@/components/page-header";
import { InvoiceDocument } from "@/components/docs/invoice-document";
import { ActionForm } from "@/components/docs/action-form";
import { billPurchaseOrderAction, closePurchaseOrderAction } from "../../doc-actions";
import { PO_BADGE } from "../badge";
import { Attachments } from "@/components/attachments/attachments";

export default async function PurchaseOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const po = await db.purchaseOrder.findFirst({ where: { id, companyId: ctx.company.id }, include: { vendor: { select: { displayName: true } }, bill: { select: { id: true } } } });
  const view = await loadDocView(ctx.company.id, "po", id);
  if (!po || !view) notFound();
  const canPost = ctx.can("ledger.post");
  return (
    <>
      <Link href="/expenses/purchase-orders" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Purchase orders</Link>
      <PageHeader title={`Purchase order ${po.number}`} description={<span className="flex items-center gap-2"><span className={`pn-badge ${PO_BADGE[po.status][0]}`}>{PO_BADGE[po.status][1]}</span> {po.vendor.displayName}</span>}
        actions={<Link href={`/print/po/${po.id}`} target="_blank" className="pn-btn pn-btn-secondary">Print or save PDF</Link>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Purchase order saved. It doesn&apos;t touch your books until you bill it.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="pn-card overflow-hidden"><InvoiceDocument inv={view.doc} company={ctx.company} currency={view.currency} look={view.look} /></div>
        <aside className="grid content-start gap-6">
          {po.bill && <p className="pn-card p-5 text-[14px]">Billed: <Link className="text-brand-text underline" href={`/expenses/bills/${po.bill.id}`}>open the bill</Link>.</p>}
          {canPost && po.status === "OPEN" && (
            <section className="pn-card p-5">
              <h2 className="mb-3 text-[16px]">Turn into a bill</h2>
              <ActionForm action={billPurchaseOrderAction} hidden={{ id: po.id }} button="Create bill" className="pn-btn pn-btn-primary">
                <div><label className="pn-label" htmlFor="date">Bill date</label><input className="pn-input" type="date" id="date" name="date" defaultValue={todayISO()} /></div>
                <div><label className="pn-label" htmlFor="billNumber">Vendor&apos;s bill no. <span className="font-normal text-muted">(optional)</span></label><input className="pn-input" id="billNumber" name="billNumber" /></div>
                {po.currency !== ctx.company.currency && <div><label className="pn-label" htmlFor="fxRate">Exchange rate ({ctx.company.currency} for 1 {po.currency})</label><input className="pn-input" id="fxRate" name="fxRate" placeholder="Blank uses the saved rate" /></div>}
                <p className="pn-hint">The bill copies the order&apos;s lines. Stock-tracked products go into stock.</p>
              </ActionForm>
            </section>
          )}
          {canPost && po.status !== "BILLED" && (
            <section className="pn-card p-5">
              <ActionForm action={closePurchaseOrderAction} hidden={{ id: po.id, reopen: po.status === "CLOSED" ? "1" : "" }} button={po.status === "CLOSED" ? "Reopen order" : "Close without billing"} />
            </section>
          )}
          <Attachments companyId={ctx.company.id} kind="po" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
