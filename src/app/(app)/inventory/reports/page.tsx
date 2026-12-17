import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/documents/calc";
import { Money, PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { AGE_BUCKETS, agedStock, periodOf, profitByChannel, salesByCategory, stockByLocation, timeToSell } from "@/lib/inventory/stats";

export const metadata = { title: "Inventory reports" };

export default async function InventoryReports({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cid = ctx.company.id, cur = ctx.company.currency;
  const p = periodOf(sp.period, new Date(), sp);
  const [byChannel, byCategory, aged, sold, locations] = await Promise.all([
    profitByChannel(cid, p), salesByCategory(cid, p), agedStock(cid), timeToSell(cid, p), stockByLocation(cid),
  ]);
  const buckets = AGE_BUCKETS.map(([lo, hi, label]) => {
    const xs = aged.filter((i) => i.days >= lo && i.days < hi);
    return { label, count: xs.length, cost: xs.reduce((s, i) => s + i.stockValue, 0n) };
  });
  const avgDays = sold.length ? Math.round(sold.reduce((s, r) => s + r.days, 0) / sold.length) : null;
  const ch = byChannel.reduce((a, r) => ({ count: a.count + r.count, sales: a.sales + r.sales, shipping: a.shipping + r.shipping, fees: a.fees + r.fees, shippingCost: a.shippingCost + r.shippingCost, cost: a.cost + r.cost, profit: a.profit + r.profit }),
    { count: 0, sales: 0n, shipping: 0n, fees: 0n, shippingCost: 0n, cost: 0n, profit: 0n });
  const M = ({ m }: { m: bigint }) => <Money minor={m} currency={cur} />;

  return (
    <>
      <PageHeader title="Inventory reports" description="Where your profit comes from, what's selling, and what's sitting on the shelf." />
      <div className="mb-6"><PeriodPicker path="/inventory/reports" period={p.name} from={sp.from} to={sp.to} /></div>
      <p className="mb-4 text-[13px] text-muted">Sales reports cover {p.label.toLowerCase()} ({formatDate(p.from)} – {formatDate(p.to)}). Stock reports show today.</p>

      <Report id="by-channel" title="Profit by channel" note="Fees and shipping are taken off before profit.">
        <table className="pn-table">
          <thead><tr><th>Channel</th><th className="pn-num">Sales</th><th className="pn-num">Sold for</th><th className="pn-num">Shipping charged</th><th className="pn-num">Fees</th><th className="pn-num">Shipping paid</th><th className="pn-num">Cost of goods</th><th className="pn-num">Profit</th><th className="pn-num">Fees %</th></tr></thead>
          <tbody>
            {byChannel.map((r) => (
              <tr key={r.name}><td>{r.name}</td><td className="pn-num">{r.count}</td><td className="pn-num"><M m={r.sales} /></td><td className="pn-num"><M m={r.shipping} /></td><td className="pn-num"><M m={r.fees} /></td><td className="pn-num"><M m={r.shippingCost} /></td><td className="pn-num"><M m={r.cost} /></td><td className="pn-num font-medium"><M m={r.profit} /></td><td className="pn-num">{pct(r.fees, r.sales)}</td></tr>
            ))}
            {byChannel.length === 0 && <tr><td colSpan={9} className="text-muted">No sales in this period.</td></tr>}
          </tbody>
          {byChannel.length > 1 && <tfoot><tr className="font-semibold"><td>Total</td><td className="pn-num">{ch.count}</td><td className="pn-num"><M m={ch.sales} /></td><td className="pn-num"><M m={ch.shipping} /></td><td className="pn-num"><M m={ch.fees} /></td><td className="pn-num"><M m={ch.shippingCost} /></td><td className="pn-num"><M m={ch.cost} /></td><td className="pn-num"><M m={ch.profit} /></td><td className="pn-num">{pct(ch.fees, ch.sales)}</td></tr></tfoot>}
        </table>
      </Report>

      <Report id="by-category" title="Sales by category">
        <table className="pn-table">
          <thead><tr><th>Category</th><th className="pn-num">Units</th><th className="pn-num">Sold for</th><th className="pn-num">Profit</th><th className="pn-num">Margin</th></tr></thead>
          <tbody>
            {byCategory.map((r) => <tr key={r.name}><td>{r.name}</td><td className="pn-num">{formatQuantity(r.units)}</td><td className="pn-num"><M m={r.sales} /></td><td className="pn-num"><M m={r.profit} /></td><td className="pn-num">{pct(r.profit, r.sales)}</td></tr>)}
            {byCategory.length === 0 && <tr><td colSpan={5} className="text-muted">No sales in this period.</td></tr>}
          </tbody>
        </table>
      </Report>

      <Report id="aged" title="Aged stock" note="How long what's on the shelf has been there, from its purchase date (or when it was added).">
        <table className="pn-table">
          <thead><tr><th>Age</th><th className="pn-num">Items</th><th className="pn-num">Stock value (cost)</th></tr></thead>
          <tbody>{buckets.map((b) => <tr key={b.label}><td>{b.label}</td><td className="pn-num">{b.count}</td><td className="pn-num"><M m={b.cost} /></td></tr>)}</tbody>
        </table>
        {aged.some((i) => i.days >= 60) && (
          <>
            <h3 className="mt-5 px-1 text-[14px] font-semibold">Slow movers (60+ days)</h3>
            <table className="pn-table mt-2">
              <thead><tr><th>Item</th><th>Location</th><th className="pn-num">Days</th><th className="pn-num">Qty</th><th className="pn-num">Cost</th><th>Listed</th></tr></thead>
              <tbody>
                {aged.filter((i) => i.days >= 60).slice(0, 50).map((i) => (
                  <tr key={i.id}><td><Link href={`/inventory/${i.id}`} className="text-brand-text hover:underline">{i.name}</Link></td><td>{i.location}</td><td className="pn-num">{i.days}</td><td className="pn-num">{formatQuantity(i.qtyOnHand)}</td><td className="pn-num"><M m={i.stockValue} /></td><td>{i._count.listings ? `${i._count.listings} channel${i._count.listings === 1 ? "" : "s"}` : <span className="text-warning">Not listed</span>}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Report>

      <Report id="time-to-sell" title="Time to sell" note={avgDays != null ? `On average, items sold ${avgDays} day${avgDays === 1 ? "" : "s"} after you got them.` : undefined}>
        <table className="pn-table">
          <thead><tr><th>Sold</th><th>Item</th><th>Channel</th><th className="pn-num">Sold for</th><th className="pn-num">Days to sell</th></tr></thead>
          <tbody>
            {sold.slice(0, 100).map((r) => <tr key={r.id}><td>{formatDate(r.soldAt)}</td><td>{r.name}</td><td>{r.channel}</td><td className="pn-num"><M m={r.price} /></td><td className="pn-num">{r.days}</td></tr>)}
            {sold.length === 0 && <tr><td colSpan={5} className="text-muted">No sales in this period.</td></tr>}
          </tbody>
        </table>
      </Report>

      <Report id="by-location" title="Stock by location">
        <table className="pn-table">
          <thead><tr><th>Location</th><th className="pn-num">Products</th><th className="pn-num">Units</th><th className="pn-num">Cost</th><th className="pn-num">Asking</th></tr></thead>
          <tbody>
            {locations.map((r) => <tr key={r.name}><td><Link href={`/inventory?q=${encodeURIComponent(r.name === "No location" ? "" : r.name)}`} className="hover:underline">{r.name}</Link></td><td className="pn-num">{r.products}</td><td className="pn-num">{formatQuantity(r.units)}</td><td className="pn-num"><M m={r.cost} /></td><td className="pn-num"><M m={r.asking} /></td></tr>)}
            {locations.length === 0 && <tr><td colSpan={5} className="text-muted">Nothing in stock.</td></tr>}
          </tbody>
        </table>
      </Report>
    </>
  );
}

function pct(part: bigint, whole: bigint) {
  return whole > 0n ? `${(Number((part * 1000n) / whole) / 10).toFixed(1)}%` : "—";
}

function Report({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="pn-card mb-6 overflow-x-auto" aria-labelledby={`${id}-h`} data-testid={`report-${id}`}>
      <div className="px-6 pt-5">
        <h2 id={`${id}-h`} className="text-[18px] font-semibold">{title}</h2>
        {note && <p className="text-[13px] text-muted">{note}</p>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}
