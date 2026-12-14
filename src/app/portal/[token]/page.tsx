import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { portalCustomer } from "@/lib/portal";

export default async function PortalHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await portalCustomer(token);
  if (!c) notFound();
  const invoices = await db.invoice.findMany({ where: { companyId: c.companyId, customerId: c.id, status: "POSTED" }, orderBy: [{ date: "desc" }, { number: "desc" }], take: 200 });
  const byCur = new Map<string, bigint>();
  for (const i of invoices) byCur.set(i.currency, (byCur.get(i.currency) ?? 0n) + i.total - i.amountPaid);
  const today = new Date();
  return (
    <>
      <h1 className="text-[28px] leading-[38px]">Your invoices</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="pn-card p-5">
          <p className="text-muted">Balance due</p>
          {[...byCur].filter(([, v]) => v !== 0n).length === 0 ? <p className="text-[24px] font-semibold">Nothing due</p>
            : [...byCur].filter(([, v]) => v !== 0n).map(([cur, v]) => <p key={cur} className="text-[24px] font-semibold">{formatAmount(v, cur, { symbol: true })}</p>)}
        </div>
        <div className="pn-card flex flex-col justify-between p-5">
          <p className="text-muted">Everything we&apos;ve billed and received, with a running balance.</p>
          <Link href={`/portal/${token}/statement`} className="pn-btn pn-btn-secondary mt-3 self-start">View statement</Link>
        </div>
      </div>
      <div className="pn-card mt-6 overflow-x-auto">
        {invoices.length === 0 ? <p className="p-6 text-muted">No invoices yet.</p> : (
          <table className="pn-table">
            <thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th className="pn-num">Total</th><th className="pn-num">Balance</th></tr></thead>
            <tbody>
              {invoices.map((i) => {
                const open = i.total - i.amountPaid;
                return (
                  <tr key={i.id}>
                    <td><Link href={`/portal/${token}/invoices/${i.id}`} className="font-medium text-brand-text hover:underline">{i.number}</Link></td>
                    <td>{formatDate(i.date)}</td>
                    <td className={open > 0n && i.dueDate < today ? "text-danger" : "text-muted"}>{formatDate(i.dueDate)}{open > 0n && i.dueDate < today ? " · overdue" : ""}</td>
                    <td className="pn-num">{formatAmount(i.total, i.currency, { symbol: true })}</td>
                    <td className="pn-num">{open > 0n ? formatAmount(open, i.currency, { symbol: true }) : <span className="text-success">Paid</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
