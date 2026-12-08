import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { BANK_DETAIL_TYPES } from "@/lib/banking/service";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { ConfirmForm } from "@/components/confirm-form";
import { undoReconcileAction } from "../actions";

export const metadata = { title: "Reconcile" };

export default async function ReconcilePage({ searchParams }: { searchParams: Promise<{ finished?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const [accounts, history] = await Promise.all([
    db.account.findMany({ where: { companyId: ctx.company.id, isActive: true, detailType: { in: BANK_DETAIL_TYPES } }, orderBy: { code: "asc" } }),
    db.reconciliation.findMany({ where: { companyId: ctx.company.id }, include: { account: { select: { name: true } }, _count: { select: { lines: true } } }, orderBy: { statementDate: "desc" }, take: 50 }),
  ]);
  const latest = new Set(accounts.map((a) => history.find((h) => h.accountId === a.id)?.id).filter(Boolean));
  return (
    <>
      <PageHeader title="Reconcile" description="Check your books against a bank or card statement, line by line." />
      {sp.finished && <p className="pn-alert pn-alert-success mb-6" role="status">Reconciled. Those lines are now marked cleared.</p>}
      {ctx.can("ledger.post") && (
        <form action="/banking/reconcile/start" className="pn-card mb-6 grid gap-5 p-6 md:grid-cols-[1fr_190px_190px_auto] md:items-end">
          <div>
            <label className="pn-label" htmlFor="account">Account</label>
            <select className="pn-input" id="account" name="account" required>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="pn-label" htmlFor="date">Statement ending date</label>
            <input className="pn-input" type="date" id="date" name="date" required defaultValue={todayISO()} />
          </div>
          <div>
            <label className="pn-label" htmlFor="balance">Ending balance</label>
            <input className="pn-input text-right" id="balance" name="balance" required inputMode="decimal" placeholder="0.00" />
          </div>
          <button className="pn-btn pn-btn-primary">Start reconciling</button>
        </form>
      )}
      <h2 className="mb-3 text-[16px]">History</h2>
      {history.length === 0 ? <EmptyState title="Nothing reconciled yet">Reconcile each account monthly, when the statement arrives.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Account</th><th>Statement date</th><th className="pn-num">Beginning</th><th className="pn-num">Ending</th><th className="pn-num">Lines</th><th>By</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="font-medium">{h.account.name}</td>
                  <td>{formatDate(h.statementDate)}</td>
                  <td className="pn-num"><Money minor={h.beginningBalance} currency={cur} /></td>
                  <td className="pn-num"><Money minor={h.statementBalance} currency={cur} /></td>
                  <td className="pn-num">{h._count.lines}</td>
                  <td className="text-muted">{h.createdByName} · {formatDate(h.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ctx.can("ledger.post") && history.filter((h) => latest.has(h.id)).length > 0 && (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {history.filter((h) => latest.has(h.id)).map((h) => (
            <ConfirmForm key={h.id} id={h.id} action={undoReconcileAction} title={`Undo ${h.account.name} to ${formatDate(h.statementDate)}`} text="Only the latest reconciliation of an account can be undone. Its lines become uncleared again." button="Undo reconciliation" confirmText="Undo this reconciliation?" />
          ))}
        </div>
      )}
      <p className="mt-6 text-[13px] text-muted">Tip: import the same statement in <Link className="text-brand-text underline" href="/banking">Banking</Link> first. Lines added or matched from it are ticked for you.</p>
    </>
  );
}
