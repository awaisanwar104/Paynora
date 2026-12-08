import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { payablesAging } from "@/lib/documents/service";
import { PageHeader } from "@/components/page-header";
import { AgingReport } from "@/components/docs/aging-report";

export const metadata = { title: "Payables aging" };

export default async function ApAgingPage() {
  const ctx = await requirePermission("ledger.view");
  const rows = await payablesAging(ctx.company.id);
  return (
    <>
      <Link href="/reports" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Reports</Link>
      <PageHeader title="Payables aging" description="Who you owe, and how late you are." />
      <AgingReport rows={rows.map((r) => ({ ...r, party: r.vendor }))} currency={ctx.company.currency} asOf={new Date()} partyHref={(id) => `/expenses/vendors/${id}`} empty="Every bill is paid." />
    </>
  );
}
