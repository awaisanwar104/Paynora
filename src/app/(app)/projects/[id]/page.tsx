import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatDuration, projectFigures } from "@/lib/projects/service";
import { Money, PageHeader } from "@/components/page-header";
import { ProjectForm } from "../project-form";

export const metadata = { title: "Project" };

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const p = await db.project.findFirst({ where: { id, companyId } });
  if (!p) notFound();
  const [[f], invoices, bills, expenses, time, customers] = await Promise.all([
    projectFigures(companyId, id),
    db.invoice.findMany({ where: { projectId: id }, include: { customer: true }, orderBy: { date: "desc" } }),
    db.bill.findMany({ where: { projectId: id }, include: { vendor: true }, orderBy: { date: "desc" } }),
    db.expense.findMany({ where: { projectId: id }, include: { vendor: true }, orderBy: { date: "desc" } }),
    db.timeEntry.findMany({ where: { projectId: id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 100 }),
    db.customer.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }),
  ]);
  const docs = [
    ...invoices.map((d) => ({ id: d.id, href: `/sales/invoices/${d.id}`, type: "Invoice", label: `${d.number} · ${d.customer.displayName}`, date: d.date, amount: d.subtotal, void: d.status === "VOID" })),
    ...bills.map((d) => ({ id: d.id, href: `/expenses/bills/${d.id}`, type: "Bill", label: d.vendor.displayName, date: d.date, amount: -d.total, void: d.status === "VOID" })),
    ...expenses.map((d) => ({ id: d.id, href: `/expenses/spend/${d.id}`, type: "Expense", label: d.vendor?.displayName ?? "Expense", date: d.date, amount: -d.total, void: d.status === "VOID" })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());
  const canPost = ctx.can("ledger.post") && p.status === "ACTIVE";
  const usedBudget = p.budget ? Number(((f.costs + f.laborCost) * 100n) / (p.budget || 1n)) : null;
  return (
    <>
      <Link href="/projects" className="text-brand-text">← Projects</Link>
      <PageHeader title={p.name} description={f.customer ?? "Internal project"}
        actions={canPost && (
          <>
            <Link href={`/time?project=${p.id}`} className="pn-btn pn-btn-secondary">Log time</Link>
            {p.customerId && <Link href={`/sales/invoices/new?project=${p.id}`} className="pn-btn pn-btn-secondary">New invoice</Link>}
            <Link href={`/expenses/spend/new?project=${p.id}`} className="pn-btn pn-btn-secondary">New expense</Link>
          </>
        )} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Project created. Tag invoices, bills, expenses and time to it.</p>}
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        {([["Income", f.income], ["Costs", f.costs], ["Labour (estimated)", f.laborCost], ["Profit", f.profit]] as const).map(([l, m]) => (
          <div key={l} className="pn-card p-5"><p className="text-muted">{l}</p><p className="mt-1 text-[22px] font-semibold"><Money minor={m} currency={cur} /></p></div>
        ))}
      </div>
      <p className="mb-6 text-muted">
        {formatDuration(f.minutes)} hours logged{f.unbilled > 0n && <> · <Link href={`/time/bill?customer=${p.customerId}`} className="text-brand-text underline">{formatAmount(f.unbilled, cur, { symbol: true })} of time not yet billed</Link></>}
        {usedBudget !== null && <> · {usedBudget}% of the {formatAmount(p.budget!, cur, { symbol: true })} budget used</>}
      </p>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="pn-card self-start overflow-hidden">
          <h2 className="px-5 pt-5 pb-3 text-[16px]">Transactions</h2>
          {docs.length === 0 ? <p className="px-5 pb-5 text-muted">Nothing tagged to this project yet.</p> : (
            <table className="pn-table">
              <thead><tr><th>Date</th><th>Type</th><th>Name</th><th className="pn-num">Amount</th></tr></thead>
              <tbody>{docs.map((d) => (
                <tr key={d.id} className={d.void ? "opacity-50" : ""}>
                  <td>{formatDate(d.date)}</td><td>{d.type}{d.void && " (void)"}</td>
                  <td><Link href={d.href} className="hover:text-brand-text">{d.label}</Link></td>
                  <td className="pn-num"><Money minor={d.amount} currency={cur} /></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
        <section className="pn-card self-start overflow-hidden">
          <h2 className="px-5 pt-5 pb-3 text-[16px]">Time</h2>
          {time.length === 0 ? <p className="px-5 pb-5 text-muted">No time logged yet.</p> : (
            <table className="pn-table">
              <thead><tr><th>Date</th><th>Who</th><th>Notes</th><th className="pn-num">Hours</th><th>Billing</th></tr></thead>
              <tbody>{time.map((t) => (
                <tr key={t.id}>
                  <td>{formatDate(t.date)}</td><td>{t.personName}</td><td className="text-muted">{t.description}</td>
                  <td className="pn-num">{formatDuration(t.minutes)}</td>
                  <td>{!t.billable ? <span className="text-muted">Not billable</span> : t.invoiceId ? <Link href={`/sales/invoices/${t.invoiceId}`} className="pn-badge pn-badge-success">Billed</Link> : <span className="pn-badge pn-badge-warning">Unbilled</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      </div>
      {ctx.can("ledger.post") && (
        <div className="mt-8 max-w-[820px]">
          <h2 className="mb-3 text-[18px]">Project details</h2>
          <ProjectForm customers={customers} project={{ id: p.id, name: p.name, customerId: p.customerId ?? "", hourlyRate: p.hourlyRate != null ? formatAmount(p.hourlyRate, cur) : "", budget: p.budget != null ? formatAmount(p.budget, cur) : "", notes: p.notes ?? "", status: p.status }} />
        </div>
      )}
    </>
  );
}
