import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { projectFigures, formatDuration } from "@/lib/projects/service";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const rows = (await projectFigures(ctx.company.id)).filter((p) => sp.all || p.status === "ACTIVE");
  return (
    <>
      <PageHeader title="Projects" description="Track income, costs and time per job, and see what each one earns."
        actions={ctx.can("ledger.post") && <><Link href="/time" className="pn-btn pn-btn-secondary">Time</Link><Link href="/projects/new" className="pn-btn pn-btn-primary">New project</Link></>} />
      <form className="mb-4 flex items-center gap-3">
        <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="all" value="1" defaultChecked={!!sp.all} /> Show completed</label>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      {rows.length === 0 ? <EmptyState title="No projects yet">Create a project, then tag invoices, bills, expenses and time to it.</EmptyState> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[860px]">
            <thead><tr><th>Project</th><th>Customer</th><th className="pn-num">Income</th><th className="pn-num">Costs</th><th className="pn-num">Labour</th><th className="pn-num">Profit</th><th className="pn-num">Hours</th><th className="pn-num">Unbilled</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={p.status === "ACTIVE" ? "" : "opacity-60"}>
                  <td><Link href={`/projects/${p.id}`} className="font-medium hover:text-brand-text">{p.name}</Link>{p.status === "COMPLETED" && <span className="ml-2 text-muted">completed</span>}</td>
                  <td className="text-muted">{p.customer ?? "Internal"}</td>
                  <td className="pn-num"><Money minor={p.income} currency={cur} /></td>
                  <td className="pn-num"><Money minor={p.costs} currency={cur} /></td>
                  <td className="pn-num"><Money minor={p.laborCost} currency={cur} /></td>
                  <td className="pn-num font-semibold"><Money minor={p.profit} currency={cur} /></td>
                  <td className="pn-num">{formatDuration(p.minutes)}</td>
                  <td className="pn-num"><Money minor={p.unbilled} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-[13px] text-muted">Income is invoiced amounts before tax. Labour is estimated from employees&apos; pay rates (salaries over 2,080 hours a year) for time they logged.</p>
    </>
  );
}
