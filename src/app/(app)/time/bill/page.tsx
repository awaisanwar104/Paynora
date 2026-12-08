import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatDuration, timeAmount, unbilledTime } from "@/lib/projects/service";
import { EmptyState, PageHeader } from "@/components/page-header";
import { BillTimeForm } from "../time-forms";

export const metadata = { title: "Bill time" };

export default async function BillTimePage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const all = await unbilledTime(companyId);
  const byCustomer = new Map<string, { name: string; amount: bigint; count: number }>();
  for (const t of all) {
    const row = byCustomer.get(t.customerId!) ?? { name: t.customer!.displayName, amount: 0n, count: 0 };
    row.amount += timeAmount(t.minutes, t.rate ?? 0n);
    row.count++;
    byCustomer.set(t.customerId!, row);
  }
  const customerId = sp.customer && byCustomer.has(sp.customer) ? sp.customer : byCustomer.size === 1 ? [...byCustomer.keys()][0] : null;
  const income = await db.account.findMany({ where: { companyId, isActive: true, type: "INCOME" }, orderBy: { code: "asc" } });
  return (
    <>
      <Link href="/time" className="text-brand-text">← Time</Link>
      <PageHeader title="Bill time" description="Turn billable time into an invoice. Each entry becomes an invoice line, in hours." />
      {byCustomer.size === 0 ? <EmptyState title="Nothing to bill">Billable time with a customer shows up here until it&apos;s invoiced.</EmptyState> : (
        <>
          <div className="mb-6 flex flex-wrap gap-2">
            {[...byCustomer].map(([id, c]) => (
              <Link key={id} href={`/time/bill?customer=${id}`} aria-current={id === customerId ? "page" : undefined}
                className={`pn-card px-4 py-3 ${id === customerId ? "border-brand" : "hover:border-brand"}`}>
                <span className="font-medium">{c.name}</span> <span className="text-muted">· {c.count} {c.count === 1 ? "entry" : "entries"} · {formatAmount(c.amount, cur, { symbol: true })}</span>
              </Link>
            ))}
          </div>
          {customerId ? (
            <BillTimeForm customerId={customerId} today={todayISO()} currency={cur}
              income={income.map((a) => ({ id: a.id, label: `${a.code} ${a.name}` }))}
              entries={all.filter((t) => t.customerId === customerId).map((t) => {
                const amount = timeAmount(t.minutes, t.rate ?? 0n);
                return { id: t.id, date: formatDate(t.date), who: t.personName, project: t.project?.name ?? "", notes: [t.item?.name, t.description].filter(Boolean).join(" · "), hours: formatDuration(t.minutes), rate: formatAmount(t.rate ?? 0n, cur), amountMinor: amount.toString(), amount: formatAmount(amount, cur) };
              })} />
          ) : <p className="text-muted">Choose a customer.</p>}
        </>
      )}
    </>
  );
}
