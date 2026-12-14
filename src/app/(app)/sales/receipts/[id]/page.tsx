import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadDocView } from "@/lib/documents/views";
import { PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";
import { InvoiceDocument } from "@/components/docs/invoice-document";
import { VoidForm } from "@/components/docs/void-form";
import { voidSalesReceiptAction } from "../../doc-actions";
import { Attachments } from "@/components/attachments/attachments";

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const r = await db.salesReceipt.findFirst({ where: { id, companyId: ctx.company.id }, include: { depositAccount: { select: { code: true, name: true } } } });
  const view = await loadDocView(ctx.company.id, "receipt", id);
  if (!r || !view) notFound();
  return (
    <>
      <Link href="/sales/receipts" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Sales receipts</Link>
      <PageHeader title={`Sales receipt ${r.number}`} description={<PostedBadge status={r.status} />}
        actions={<Link href={`/print/receipt/${r.id}`} target="_blank" className="pn-btn pn-btn-secondary">Print or save PDF</Link>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Sale recorded: the money is in {r.depositAccount.name} and the income is booked.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Sales receipt voided. A reversing entry was posted.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="pn-card overflow-hidden"><InvoiceDocument inv={view.doc} company={ctx.company} currency={view.currency} look={view.look} /></div>
        <aside className="grid content-start gap-6">
          <section className="pn-card p-5 text-[14px]">
            <h2 className="text-[16px]">In your books</h2>
            <p className="mt-2 text-muted">Deposited to {r.depositAccount.code} {r.depositAccount.name}.</p>
            <Link href={`/journal/${r.journalEntryId}`} className="mt-3 inline-block text-[13px] text-brand-text underline">View journal entry</Link>
          </section>
          {ctx.can("ledger.post") && r.status === "POSTED" && <VoidForm id={r.id} action={voidSalesReceiptAction} what="sales receipt" />}
          <Attachments companyId={ctx.company.id} kind="receipt" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
