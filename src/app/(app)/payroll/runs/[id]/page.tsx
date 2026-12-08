import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/documents/calc";
import { employeeName } from "@/lib/payroll/calc";
import { Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";
import { VoidForm } from "@/components/docs/void-form";
import { voidPayRunAction } from "../../actions";

export const metadata = { title: "Pay run" };

export default async function PayRunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("payroll.manage");
  const cur = ctx.company.currency;
  const run = await db.payRun.findFirst({ where: { id, companyId: ctx.company.id }, include: { stubs: { include: { employee: true } }, payFromAccount: true } });
  if (!run) notFound();
  const entry = await db.journalEntry.findUnique({ where: { id: run.journalEntryId }, select: { id: true, number: true } });
  const stubs = run.stubs.sort((a, b) => employeeName(a.employee).localeCompare(employeeName(b.employee)));
  return (
    <>
      <Link href="/payroll" className="text-brand-text">← Pay runs</Link>
      <PageHeader title={`Pay run ${run.number}`} description={<>Paid {formatDate(run.payDate)} from {run.payFromAccount.name} · period {formatDate(run.periodStart)} to {formatDate(run.periodEnd)} · <PostedBadge status={run.status} /></>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Payroll run and posted to your books.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Pay run voided. A reversing entry was posted.</p>}
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        {[["Gross pay", run.gross], ["Withheld (taxes and deductions)", run.employeeTaxes + run.deductions], ["Employer taxes", run.employerTaxes], ["Net pay", run.net]].map(([l, m]) => (
          <div key={l as string} className="pn-card p-5"><p className="text-muted">{l as string}</p><p className="mt-1 text-[22px] font-semibold"><Money minor={m as bigint} currency={cur} /></p></div>
        ))}
      </div>
      <div className="pn-card mb-6 overflow-x-auto">
        <table className="pn-table min-w-[760px]">
          <thead><tr><th>Employee</th><th className="pn-num">Hours</th><th className="pn-num">Gross</th><th className="pn-num">Taxes</th><th className="pn-num">Deductions</th><th className="pn-num">Employer taxes</th><th className="pn-num">Net pay</th><th /></tr></thead>
          <tbody>
            {stubs.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/payroll/employees/${s.employeeId}`} className="font-medium hover:text-brand-text">{employeeName(s.employee)}</Link></td>
                <td className="pn-num">{s.hours != null ? formatQuantity(s.hours) : "–"}</td>
                <td className="pn-num"><Money minor={s.gross} currency={cur} /></td>
                <td className="pn-num"><Money minor={s.employeeTaxes} currency={cur} /></td>
                <td className="pn-num"><Money minor={s.deductions} currency={cur} /></td>
                <td className="pn-num"><Money minor={s.employerTaxes} currency={cur} /></td>
                <td className="pn-num font-semibold"><Money minor={s.net} currency={cur} /></td>
                <td className="text-right"><Link href={`/print/paystub/${s.id}`} className="pn-btn pn-btn-ghost pn-btn-sm" target="_blank">Pay stub</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {entry && <p className="mb-6 text-muted">Posted as <Link href={`/journal/${entry.id}`} className="text-brand-text underline">journal entry #{entry.number}</Link>.</p>}
      {run.status === "POSTED" && <div className="max-w-[560px]"><VoidForm id={run.id} action={voidPayRunAction} what="pay run" note="Voiding reverses the whole run in your books. Use it if the run was a mistake; if people were already paid, sort out the payments with your bank first." /></div>}
    </>
  );
}
