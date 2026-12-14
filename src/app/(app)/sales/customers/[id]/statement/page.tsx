import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { formatDate, isoDate, parseISODate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { customerStatement } from "@/lib/documents/sales-more";
import { StatementDocument } from "@/components/docs/statement-document";
import { PrintButton } from "../../../../reports/[kind]/print-button";

export const metadata = { title: "Customer statement" };

export default async function StatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const to = parseISODate(sp.to) ?? new Date();
  const from = parseISODate(sp.from) ?? new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 2, 1));
  const st = await customerStatement(ctx.company.id, id, from, to);
  if (!st) notFound();
  return (
    <>
      <Link href={`/sales/customers/${id}`} className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3 print:hidden">← {st.customer.displayName}</Link>
      <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div><label className="pn-label" htmlFor="from">From</label><input className="pn-input" type="date" id="from" name="from" defaultValue={isoDate(st.from)} /></div>
        <div><label className="pn-label" htmlFor="to">To</label><input className="pn-input" type="date" id="to" name="to" defaultValue={isoDate(st.to)} /></div>
        <button className="pn-btn pn-btn-primary">Update</button>
        <PrintButton />
      </form>
      <StatementDocument st={st} companyName={ctx.company.name} />
    </>
  );
}
