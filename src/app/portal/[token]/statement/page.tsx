import Link from "next/link";
import { notFound } from "next/navigation";
import { customerStatement } from "@/lib/documents/sales-more";
import { portalCustomer } from "@/lib/portal";
import { StatementDocument } from "@/components/docs/statement-document";
import { PrintButton } from "../../../print/invoice/[id]/print-button";

export default async function PortalStatement({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await portalCustomer(token);
  if (!c) notFound();
  const to = new Date();
  const from = new Date(Date.UTC(to.getUTCFullYear() - 1, to.getUTCMonth(), 1));
  const st = await customerStatement(c.companyId, c.id, from, to);
  if (!st) notFound();
  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href={`/portal/${token}`} className="pn-btn pn-btn-ghost pn-btn-sm -ml-3">← All invoices</Link>
        <PrintButton />
      </div>
      <StatementDocument st={st} companyName={c.company.name}
        link={(l) => (l.kind === "Invoice" ? `/portal/${token}/invoices/${l.href.split("/").pop()}` : null)}
        openLink={(id) => `/portal/${token}/invoices/${id}`} />
    </>
  );
}
