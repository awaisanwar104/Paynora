import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { InvoiceDocument, invoiceInclude } from "@/components/docs/invoice-document";
import { PrintButton } from "./print-button";

export default async function PrintInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const inv = await db.invoice.findFirst({ where: { id, companyId: ctx.company.id }, include: invoiceInclude });
  if (!inv) notFound();
  return (
    <div className="min-h-screen bg-sunken py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[820px] justify-end print:hidden"><PrintButton /></div>
      <div className="mx-auto max-w-[820px] shadow-sm print:shadow-none"><InvoiceDocument inv={inv} company={ctx.company} currency={ctx.company.currency} /></div>
    </div>
  );
}

export const metadata = { title: "Invoice" };
