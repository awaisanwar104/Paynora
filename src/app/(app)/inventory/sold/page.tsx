import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/documents/calc";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { soldList, type SoldFilter } from "@/lib/inventory/import";
import { saleProfit } from "@/lib/inventory/selling";
import { undoSaleAction } from "../actions";

export const metadata = { title: "Sold" };

export default async function SoldPage({ searchParams }: { searchParams: Promise<SoldFilter> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cid = ctx.company.id, cur = ctx.company.currency;
  const [rows, channels] = await Promise.all([
    soldList(cid, sp, 500),
    db.salesChannel.findMany({ where: { companyId: cid }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
  ]);
  const posted = rows.filter((r) => r.status === "POSTED");
  const t = posted.reduce((a, r) => ({
    sales: a.sales + r.price + r.shippingCharged, fees: a.fees + r.fees, ship: a.ship + r.shippingCost, profit: a.profit + saleProfit(r), units: a.units + r.quantity,
  }), { sales: 0n, fees: 0n, ship: 0n, profit: 0n, units: 0n });
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  const canPost = ctx.can("ledger.post");

  return (
    <>
      <PageHeader title="Sold" description="Every sale you've marked, with fees, shipping and profit."
        actions={<a href={`/inventory/sold/csv${qs ? `?${qs}` : ""}`} className="pn-btn pn-btn-secondary">Export CSV</a>} />
      <form className="pn-card mb-6 grid gap-3 p-4 sm:grid-cols-[1fr_180px_150px_150px_auto_auto]" role="search">
        <div><label className="pn-label" htmlFor="sq">Search</label><input className="pn-input" id="sq" name="q" defaultValue={sp.q ?? ""} placeholder="Item, buyer, order #" /></div>
        <div><label className="pn-label" htmlFor="sc">Channel</label>
          <select className="pn-input" id="sc" name="channel" defaultValue={sp.channel ?? ""}><option value="">All channels</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </div>
        <div><label className="pn-label" htmlFor="sf">From</label><input className="pn-input" id="sf" name="from" type="date" defaultValue={sp.from ?? ""} /></div>
        <div><label className="pn-label" htmlFor="st">To</label><input className="pn-input" id="st" name="to" type="date" defaultValue={sp.to ?? ""} /></div>
        <div className="flex flex-col justify-end gap-1 text-[13px]">
          <label className="flex items-center gap-2"><input type="checkbox" name="below" value="1" defaultChecked={!!sp.below} /> Below lowest price</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="undone" value="1" defaultChecked={!!sp.undone} /> Show undone</label>
        </div>
        <div className="flex items-end gap-2"><button className="pn-btn pn-btn-primary">Filter</button>{qs && <Link href="/inventory/sold" className="pn-btn pn-btn-ghost">Clear</Link>}</div>
      </form>

      <section className="mb-6 grid gap-4 sm:grid-cols-5" aria-label="Totals" data-testid="sold-totals">
        <Total label="Sales" value={<Money minor={t.sales} currency={cur} />} note={`${formatQuantity(t.units)} units`} />
        <Total label="Fees" value={<Money minor={t.fees} currency={cur} />} />
        <Total label="Shipping paid" value={<Money minor={t.ship} currency={cur} />} />
        <Total label="Profit" value={<Money minor={t.profit} currency={cur} />} />
        <Total label="Sales shown" value={String(posted.length)} note={rows.length === 500 ? "First 500 — narrow the dates" : undefined} />
      </section>

      {rows.length === 0 ? <EmptyState title="Nothing sold yet"><p className="mt-2 text-muted">Open an item and use Mark as sold. It shows up here.</p></EmptyState> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table" data-testid="sold-table">
            <thead><tr><th>When</th><th>Item</th><th>Channel</th><th className="pn-num">Qty</th><th className="pn-num">Sold for</th><th className="pn-num">Fees</th><th className="pn-num" title="Shipping paid minus shipping charged">Net shipping</th><th className="pn-num">Cost</th><th className="pn-num">Profit</th><th>Buyer</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const below = r.item.minPrice != null && (r.price * 1000n) / r.quantity < r.item.minPrice;
                return (
                  <tr key={r.id} className={r.status === "VOID" ? "text-muted line-through" : ""}>
                    <td className="whitespace-nowrap">{formatDate(r.soldAt)}</td>
                    <td><Link href={`/inventory/${r.item.id}`} className="font-medium text-brand-text hover:underline">{r.item.name}</Link>{r.orderNumber && <span className="block text-[12px] text-muted">#{r.orderNumber}</span>}</td>
                    <td><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: r.channel.color }} aria-hidden />{r.channel.name}</span></td>
                    <td className="pn-num">{formatQuantity(r.quantity)}</td>
                    <td className="pn-num"><Money minor={r.price} currency={cur} />{below && <span className="block text-[11px] text-danger">below lowest</span>}</td>
                    <td className="pn-num"><Money minor={r.fees} currency={cur} /></td>
                    <td className="pn-num"><Money minor={r.shippingCost - r.shippingCharged} currency={cur} /></td>
                    <td className="pn-num"><Money minor={r.cost} currency={cur} /></td>
                    <td className="pn-num font-medium"><Money minor={saleProfit(r)} currency={cur} /></td>
                    <td>{r.buyer}</td>
                    <td className="whitespace-nowrap text-right">
                      {canPost && r.status === "POSTED" && <ActionForm action={undoSaleAction} hidden={{ saleId: r.id }} button="Undo" inline className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Undo this sale? The entry is reversed and the stock comes back." />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Total({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="pn-card p-4">
      <p className="text-[12px] font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-[20px] font-semibold">{value}</p>
      {note && <p className="text-[12px] text-muted">{note}</p>}
    </div>
  );
}
