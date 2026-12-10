import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { formatRate } from "@/lib/documents/calc";
import { KIND_LABEL } from "@/lib/payroll/calc";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ItemForm } from "../forms";
import { KINDS } from "../options";

export const metadata = { title: "Taxes and deductions" };

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("payroll.manage");
  const items = await db.payrollItem.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ isActive: "desc" }, { kind: "asc" }, { name: "asc" }] });
  return (
    <>
      <PageHeader title="Taxes and deductions" description="Worked out as a percentage of gross pay in every pay run. A yearly wage cap stops an item once an employee's pay this year passes it." />
      {sp.saved && <p className="pn-alert pn-alert-success mb-6" role="status">Saved. Changes apply from the next pay run.</p>}
      <div className="mb-6"><ItemForm kinds={KINDS} /></div>
      {items.length === 0 ? <EmptyState title="Nothing withheld yet">Add income tax withholding, social security, pension or anything else taken from pay, and any taxes the company pays on top.</EmptyState> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[640px]">
            <thead><tr><th>Name</th><th>Kind</th><th className="pn-num">Rate</th><th className="pn-num">Yearly wage cap</th><th /></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className={i.isActive ? "" : "opacity-60"}>
                  <td className="font-medium">{i.name}{!i.isActive && <span className="ml-2 text-muted">inactive</span>}</td>
                  <td className="text-muted">{KIND_LABEL[i.kind]}</td>
                  <td className="pn-num">{formatRate(i.rateBps)}</td>
                  <td className="pn-num">{i.annualWageCap != null ? formatAmount(i.annualWageCap, ctx.company.currency, { symbol: true }) : "None"}</td>
                  <td className="text-right"><Link href={`/payroll/items/${i.id}`} className="pn-btn pn-btn-ghost pn-btn-sm">Edit</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
