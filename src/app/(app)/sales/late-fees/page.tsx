import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatRate } from "@/lib/documents/calc";
import { lateFeeCandidates } from "@/lib/documents/sales-more";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { chargeLateFeesAction, saveLateFeesAction } from "../doc-actions";

export const metadata = { title: "Late fees" };

export default async function LateFeesPage() {
  const ctx = await requirePermission("ledger.view");
  const c = ctx.company;
  const [due, income] = await Promise.all([
    lateFeeCandidates(c.id, new Date()),
    db.account.findMany({ where: { companyId: c.id, isActive: true, type: "INCOME" }, orderBy: { code: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Late fees" description="Charge customers a fee when an invoice is paid late. Each fee is its own small invoice, so it shows on statements and can be paid or voided." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <section className="pn-card p-6">
          <h2 className="text-[16px]">Overdue invoices ready for a fee</h2>
          {!c.lateFeeType ? <p className="mt-2 text-muted">Turn on late fees on the right first.</p> : due.length === 0 ? <p className="mt-2 text-muted">Nothing is overdue past the grace period, or a fee has already been charged.</p> : ctx.can("ledger.post") ? (
            <div className="mt-4">
              <ActionForm action={chargeLateFeesAction} button="Charge fees on ticked invoices" className="pn-btn pn-btn-primary">
                <table className="pn-table">
                  <thead><tr><th className="w-8" /><th>Invoice</th><th>Customer</th><th>Due</th><th className="pn-num">Open</th><th className="pn-num">Fee</th></tr></thead>
                  <tbody>
                    {due.map((d) => (
                      <tr key={d.id}>
                        <td><input type="checkbox" name="invoiceId" value={d.id} defaultChecked aria-label={`Charge a fee on ${d.number}`} /></td>
                        <td>{d.number}</td><td>{d.customer.displayName}</td><td className="text-muted">{formatDate(d.dueDate)}</td>
                        <td className="pn-num">{formatAmount(d.open, d.currency)} {d.currency !== c.currency ? d.currency : ""}</td>
                        <td className="pn-num">{formatAmount(d.fee, d.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ActionForm>
            </div>
          ) : <p className="mt-2 text-muted">{due.length} invoices are ready for a fee.</p>}
        </section>
        {ctx.can("company.manage") && (
          <section className="pn-card p-6">
            <h2 className="mb-3 text-[16px]">Settings</h2>
            <ActionForm action={saveLateFeesAction} button="Save" className="pn-btn pn-btn-primary">
              <div>
                <label className="pn-label" htmlFor="type">Late fee</label>
                <select className="pn-input" id="type" name="type" defaultValue={c.lateFeeType ?? ""}>
                  <option value="">Off</option><option value="FIXED">A fixed amount</option><option value="PERCENT">A percentage of what&apos;s open</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="pn-label" htmlFor="amount">Fixed amount</label><input className="pn-input text-right" id="amount" name="amount" defaultValue={c.lateFeeAmount != null ? formatAmount(c.lateFeeAmount, c.currency) : ""} placeholder="25.00" /></div>
                <div><label className="pn-label" htmlFor="percent">Or percentage</label><input className="pn-input text-right" id="percent" name="percent" defaultValue={c.lateFeeBps != null ? formatRate(c.lateFeeBps).replace("%", "") : ""} placeholder="1.5" /></div>
              </div>
              <div><label className="pn-label" htmlFor="graceDays">Grace period (days after due)</label><input className="pn-input" id="graceDays" name="graceDays" inputMode="numeric" defaultValue={c.lateFeeGraceDays} /></div>
              <div>
                <label className="pn-label" htmlFor="accountId">Income account</label>
                <select className="pn-input" id="accountId" name="accountId" defaultValue={c.lateFeeAccountId ?? ""}>
                  <option value="">Late fee income (created for you)</option>
                  {income.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                </select>
              </div>
              <label className="flex items-start gap-2 text-[14px]"><input type="checkbox" name="auto" value="1" defaultChecked={c.lateFeeAuto} className="mt-1" /> Charge automatically each day, so you don&apos;t have to come here</label>
              <p className="pn-hint">A fixed fee on a foreign-currency invoice is converted at that invoice&apos;s rate.</p>
            </ActionForm>
          </section>
        )}
      </div>
    </>
  );
}
