import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { isPrintKind, loadDocView } from "@/lib/documents/views";
import { InvoiceDocument } from "@/components/docs/invoice-document";
import { PrintButton } from "../../invoice/[id]/print-button";

export default async function PrintDocument({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isPrintKind(kind)) notFound();
  const ctx = await requirePermission("ledger.view");
  const v = await loadDocView(ctx.company.id, kind, id);
  if (!v) notFound();
  return (
    <div className="min-h-screen bg-sunken py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[820px] justify-end print:hidden"><PrintButton /></div>
      <div className="mx-auto max-w-[820px] shadow-sm print:shadow-none"><InvoiceDocument inv={v.doc} company={ctx.company} currency={v.currency} look={v.look} /></div>
    </div>
  );
}

export const metadata = { title: "Print" };
