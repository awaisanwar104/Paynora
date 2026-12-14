import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { bookValue, monthEnd, previewDepreciation } from "@/lib/assets/service";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { runDepreciationAction, undoDepreciationAction } from "./actions";

export const metadata = { title: "Fixed assets" };

export default async function AssetsPage({ searchParams }: { searchParams: Promise<{ through?: string; posted?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const lastMonthEnd = monthEnd(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 0)));
  const through = /^\d{4}-\d{2}-\d{2}$/.test(sp.through ?? "") ? monthEnd(new Date(sp.through!)) : lastMonthEnd;
  const [assets, runs, plan] = await Promise.all([
    db.fixedAsset.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ status: "asc" }, { name: "asc" }] }),
    db.depreciationRun.findMany({ where: { companyId: ctx.company.id }, orderBy: { throughDate: "desc" }, take: 24 }),
    previewDepreciation(ctx.company.id, through),
  ]);
  const post = ctx.can("ledger.post");
  const active = assets.filter((a) => a.status === "ACTIVE");
  const sum = (f: (a: (typeof assets)[number]) => bigint) => active.reduce((s, a) => s + f(a), 0n);
  const planTotal = plan.reduce((s, p) => s + p.amount, 0n);
  return (
    <>
      <PageHeader title="Fixed assets" description="Equipment, vehicles and other things you'll use for years. PAYNORA spreads their cost over their useful life (straight line, monthly)."
        actions={post && <Link href="/assets/new" className="pn-btn pn-btn-primary">Add asset</Link>} />
      {sp.posted && <p role="status" className="mb-4 text-[13px] text-success">Posted depreciation through {sp.posted}.</p>}
      {assets.length === 0 ? <EmptyState title="No fixed assets yet">Record the purchase as usual (a bill, expense or journal entry to a fixed asset account), then add it here to depreciate it.</EmptyState> : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <div className="pn-card p-5"><p className="text-muted">Cost</p><p className="text-[22px]"><Money minor={sum((a) => a.cost)} currency={cur} /></p></div>
            <div className="pn-card p-5"><p className="text-muted">Depreciated so far</p><p className="text-[22px]"><Money minor={sum((a) => a.depreciated)} currency={cur} /></p></div>
            <div className="pn-card p-5"><p className="text-muted">Book value</p><p className="text-[22px]"><Money minor={sum(bookValue)} currency={cur} /></p></div>
          </div>
          <div className="pn-card mb-6 overflow-x-auto">
            <table className="pn-table">
              <thead><tr><th>Asset</th><th>Bought</th><th className="pn-num">Cost</th><th className="pn-num">Life</th><th className="pn-num">Depreciated</th><th className="pn-num">Book value</th><th>Status</th></tr></thead>
              <tbody>
                {assets.map((a) => (
                  <tr key={a.id}>
                    <td><Link href={`/assets/${a.id}`} className="font-medium text-brand-text hover:underline">{a.name}</Link></td>
                    <td className="text-muted">{formatDate(a.purchaseDate)}</td>
                    <td className="pn-num"><Money minor={a.cost} currency={cur} /></td>
                    <td className="pn-num">{a.lifeMonths % 12 === 0 ? `${a.lifeMonths / 12} yr` : `${a.lifeMonths} mo`}</td>
                    <td className="pn-num"><Money minor={a.depreciated} currency={cur} /></td>
                    <td className="pn-num"><Money minor={bookValue(a)} currency={cur} /></td>
                    <td>{a.status === "ACTIVE" ? (a.depreciated >= a.cost - a.salvage ? <span className="text-muted">Fully depreciated</span> : "In use") : <span className="text-muted">Disposed {a.disposedAt && formatDate(a.disposedAt)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section className="pn-card mb-6 p-6">
            <h2 className="mb-1 text-[20px] leading-[30px]">Post depreciation</h2>
            <p className="mb-4 text-muted">Posts one journal entry for every asset, catching up any months not yet posted.</p>
            <form className="mb-4 flex flex-wrap items-end gap-3">
              <div><label className="pn-label" htmlFor="through">Through the end of</label><input className="pn-input" type="date" id="through" name="through" defaultValue={through.toISOString().slice(0, 10)} max={todayISO()} /></div>
              <button className="pn-btn pn-btn-secondary">Preview</button>
            </form>
            {plan.length === 0 ? <p className="text-muted">Nothing to post through {formatDate(through)}.</p> : (
              <>
                <table className="pn-table mb-4">
                  <thead><tr><th>Asset</th><th className="pn-num">Amount</th></tr></thead>
                  <tbody>
                    {plan.map((p) => <tr key={p.asset.id}><td>{p.asset.name}</td><td className="pn-num"><Money minor={p.amount} currency={cur} /></td></tr>)}
                    <tr className="font-medium"><td>Total</td><td className="pn-num"><Money minor={planTotal} currency={cur} /></td></tr>
                  </tbody>
                </table>
                {post && <ActionForm action={runDepreciationAction} hidden={{ through: through.toISOString().slice(0, 10) }} button={`Post depreciation through ${formatDate(through)}`} className="pn-btn pn-btn-primary" />}
              </>
            )}
          </section>
          {runs.length > 0 && (
            <section className="pn-card p-6">
              <h2 className="mb-3 text-[20px] leading-[30px]">Depreciation posted</h2>
              <table className="pn-table">
                <thead><tr><th>Through</th><th className="pn-num">Amount</th><th>Entry</th>{post && <th />}</tr></thead>
                <tbody>
                  {runs.map((r, i) => (
                    <tr key={r.id}>
                      <td>{formatDate(r.throughDate)}</td>
                      <td className="pn-num"><Money minor={r.total} currency={cur} /></td>
                      <td><Link href={`/journal/${r.journalEntryId}`} className="text-brand-text hover:underline">View</Link></td>
                      {post && <td className="text-right">{i === 0 && <ActionForm action={undoDepreciationAction} hidden={{ id: r.id }} button="Undo" confirmText="Reverse this depreciation entry?" className="pn-btn pn-btn-sm pn-btn-secondary" inline />}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </>
  );
}
