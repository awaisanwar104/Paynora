import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { receivablesAging } from "@/lib/documents/service";
import { PageHeader } from "@/components/page-header";
import { AgingReport } from "@/components/docs/aging-report";

export const metadata = { title: "Receivables aging" };

export default async function ArAgingPage() {
  const ctx = await requirePermission("ledger.view");
  const rows = await receivablesAging(ctx.company.id);
  return (
    <>
      <Link href="/reports" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Reports</Link>
      <PageHeader title="Receivables aging" description="Who owes you, and how late they are." />
      <AgingReport rows={rows.map((r) => ({ ...r, party: r.customer }))} currency={ctx.company.currency} asOf={new Date()} partyHref={(id) => `/sales/customers/${id}`} empty="Every invoice is paid." />
    </>
  );
}
