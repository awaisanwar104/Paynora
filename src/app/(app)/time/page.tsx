import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, isoDate, parseISODate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { addDays } from "@/lib/documents/calc";
import { formatDuration } from "@/lib/projects/service";
import { employeeName } from "@/lib/payroll/calc";
import { EmptyState, PageHeader } from "@/components/page-header";
import { DeleteTime, TimeForm } from "./time-forms";

export const metadata = { title: "Time" };

export default async function TimePage({ searchParams }: { searchParams: Promise<{ week?: string; project?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const today = parseISODate(todayISO())!;
  const anchor = parseISODate(sp.week) ?? today;
  const monday = addDays(anchor, -((anchor.getUTCDay() + 6) % 7));
  const sunday = addDays(monday, 6);
  const [entries, unbilled, employees, customers, projects, items] = await Promise.all([
    db.timeEntry.findMany({ where: { companyId, date: { gte: monday, lte: sunday } }, include: { project: true, customer: true }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
    db.timeEntry.count({ where: { companyId, billable: true, invoiceId: null } }),
    db.employee.findMany({ where: { companyId, isActive: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    db.customer.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }),
    db.project.findMany({ where: { companyId, status: "ACTIVE" }, orderBy: { name: "asc" } }),
    db.item.findMany({ where: { companyId, isActive: true, type: "SERVICE" }, orderBy: { name: "asc" } }),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const total = entries.reduce((s, e) => s + e.minutes, 0);
  const billable = entries.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);
  const canPost = ctx.can("ledger.post");
  // Payroll details are private, but employee names may be used for time by anyone who can post.
  const people = [{ id: "me", label: `Me (${ctx.user.name})` }, ...employees.map((e) => ({ id: `emp:${e.id}`, label: employeeName(e) }))];
  return (
    <>
      <PageHeader title="Time" description="Log hours against customers and projects, then bill them."
        actions={<>
          <Link href="/projects" className="pn-btn pn-btn-secondary">Projects</Link>
          {canPost && <Link href="/time/bill" className="pn-btn pn-btn-primary">Bill time{unbilled > 0 ? ` (${unbilled})` : ""}</Link>}
        </>} />
      {canPost && (
        <div className="mb-6">
          <TimeForm today={todayISO()} people={people} customers={customers.map((c) => ({ id: c.id, label: c.displayName }))}
            projects={projects.map((p) => ({ id: p.id, label: p.name, customerId: p.customerId, rate: p.hourlyRate != null ? formatAmount(p.hourlyRate, cur) : "" }))}
            items={items.map((i) => ({ id: i.id, label: i.name, price: i.salesPrice != null ? formatAmount(i.salesPrice, cur) : "" }))}
            projectId={projects.some((p) => p.id === sp.project) ? sp.project : undefined} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={`/time?week=${isoDate(addDays(monday, -7))}`} className="pn-btn pn-btn-secondary pn-btn-sm" aria-label="Previous week">←</Link>
          <h2 className="text-[18px]">Week of {formatDate(monday)}</h2>
          <Link href={`/time?week=${isoDate(addDays(monday, 7))}`} className="pn-btn pn-btn-secondary pn-btn-sm" aria-label="Next week">→</Link>
          {isoDate(monday) !== isoDate(addDays(today, -((today.getUTCDay() + 6) % 7))) && <Link href="/time" className="pn-btn pn-btn-ghost pn-btn-sm">This week</Link>}
        </div>
        <p className="text-muted">{formatDuration(total)} logged · {formatDuration(billable)} billable</p>
      </div>
      <div className="mb-4 grid grid-cols-7 gap-2 text-center">
        {days.map((d) => {
          const m = entries.filter((e) => isoDate(e.date) === isoDate(d)).reduce((s, e) => s + e.minutes, 0);
          return <div key={d.toISOString()} className="pn-card px-1 py-2"><p className="text-[12px] text-muted">{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" })}</p><p className="font-semibold tabular-nums">{m ? formatDuration(m) : "–"}</p></div>;
        })}
      </div>
      {entries.length === 0 ? <EmptyState title="No time this week" /> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[760px]">
            <thead><tr><th>Date</th><th>Who</th><th>Customer · project</th><th>Notes</th><th className="pn-num">Hours</th><th>Billing</th><th /></tr></thead>
            <tbody>{entries.map((e) => (
              <tr key={e.id}>
                <td>{formatDate(e.date)}</td>
                <td>{e.personName}</td>
                <td className="text-muted">{[e.customer?.displayName, e.project?.name].filter(Boolean).join(" · ") || "–"}</td>
                <td className="text-muted">{e.description}</td>
                <td className="pn-num">{formatDuration(e.minutes)}</td>
                <td>{!e.billable ? <span className="text-muted">Not billable</span> : e.invoiceId ? <Link href={`/sales/invoices/${e.invoiceId}`} className="pn-badge pn-badge-success">Billed</Link> : <span className="pn-badge pn-badge-warning">{e.rate != null ? `${formatAmount(e.rate, cur, { symbol: true })}/h` : "Unbilled"}</span>}</td>
                <td className="text-right">{canPost && !e.invoiceId && <DeleteTime id={e.id} />}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
