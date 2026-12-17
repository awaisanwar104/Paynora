import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { portalCustomer } from "@/lib/portal";
import { InvoiceDocument, invoiceInclude } from "@/components/docs/invoice-document";
import { PrintButton } from "../../../../print/invoice/[id]/print-button";

export default async function PortalInvoice({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const c = await portalCustomer(token);
  if (!c) notFound();
  const inv = await db.invoice.findFirst({ where: { id, companyId: c.companyId, customerId: c.id, status: "POSTED" }, include: invoiceInclude });
  if (!inv) notFound();
  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href={`/portal/${token}`} className="pn-btn pn-btn-ghost pn-btn-sm -ml-3">← All invoices</Link>
        <PrintButton />
      </div>
      <div className="shadow-sm print:shadow-none"><InvoiceDocument inv={inv} company={c.company} currency={inv.currency} /></div>
    </>
  );
}
