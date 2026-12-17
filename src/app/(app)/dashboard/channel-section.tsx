import Link from "next/link";
import { cookies } from "next/headers";
import { formatAmount } from "@/lib/money";
import { formatQuantity } from "@/lib/documents/calc";
import { Money } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { PeriodPicker } from "@/components/period-picker";
import { channelCards, periodOf } from "@/lib/inventory/stats";
import { channelStateAction } from "../inventory/actions";
import { toggleChannelCardAction } from "./actions";

/** One card per sales channel, a comparison bar chart, the best channel and money still held by platforms. */
export async function ChannelSection({ companyId, currency, canPost, period, from, to }: {
  companyId: string; currency: string; canPost: boolean; period?: string; from?: string; to?: string;
}) {
  const p = periodOf(period, new Date(), { from, to });
  const { cards, best, owed } = await channelCards(companyId, p);
  if (cards.length === 0) {
    return canPost ? (
      <section className="pn-card mt-6 p-5">
        <h2 className="text-[17px]">Selling on eBay, Facebook or somewhere else?</h2>
        <p className="mt-1 text-[14px] text-muted">Add your <Link href="/inventory/channels" className="text-brand-text underline">sales channels</Link> and each one gets a card here with its sales, fees and profit.</p>
      </section>
    ) : null;
  }
  const hidden = new Set(((await cookies()).get("pn_dash_hide")?.value ?? "").split(",").filter(Boolean));
  const shown = cards.filter((c) => !hidden.has(c.id));
  const max = shown.reduce((m, c) => (c.sales > m ? c.sales : m), 1n);
  const fmt = (m: bigint) => formatAmount(m, currency, { symbol: true });
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  return (
    <section className="mt-8" aria-labelledby="channels-h" id="channels" data-testid="channel-section">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="channels-h" className="text-[20px]">Sales channels</h2>
          <p className="text-[13px] text-muted">{p.label} · {iso(p.from)} to {iso(p.to)} · compared with the period before</p>
        </div>
        <PeriodPicker path="/dashboard" period={p.name} from={from} to={to} anchor="channels" />
      </div>

      {best && (
        <p className="pn-alert mb-4 border border-success/40 bg-success-soft" data-testid="best-channel">
          🏆 Best channel: <strong>{best.name}</strong> — <Money minor={best.profit} currency={currency} /> profit on <Money minor={best.sales} currency={currency} /> of sales.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="channel-cards">
        {shown.map((c) => (
          <Link key={c.id} href={`/inventory/sold?channel=${c.id}&from=${iso(p.from)}&to=${iso(p.to)}`} className="pn-card block p-5 transition hover:border-brand" style={{ borderTop: `4px solid ${c.color}` }} data-testid="channel-card">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[15px] font-semibold">{c.name}</h3>
              {c.change != null && <span className={`text-[12px] font-medium ${c.change >= 0 ? "text-success" : "text-danger"}`}>{c.change >= 0 ? "▲" : "▼"} {Math.abs(c.change)}%</span>}
            </div>
            <p className="mt-1 text-[24px] font-semibold"><Money minor={c.sales} currency={currency} /></p>
            <p className="text-[13px] text-muted">{formatQuantity(c.items)} sold · profit <Money minor={c.profit} currency={currency} /></p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
              <div><dt className="text-muted">Fees</dt><dd className="font-medium"><Money minor={c.fees} currency={currency} /></dd></div>
              <div><dt className="text-muted">Listed now</dt><dd className="font-medium">{c.listedNow}</dd></div>
              <div><dt className="text-muted">Avg days to sell</dt><dd className="font-medium">{c.avgDays ?? "—"}</dd></div>
            </dl>
            <Sparkline values={c.trend} color={c.color} label={`${c.name} sales, last 30 days`} />
          </Link>
        ))}
        {owed.length > 0 && (
          <div className="pn-card p-5" data-testid="owed-card">
            <h3 className="text-[15px] font-semibold">Owed by platforms</h3>
            <p className="mb-2 text-[12px] text-muted">Sales money the platforms haven&apos;t paid out yet. Record a transfer to the bank when it lands.</p>
            <ul className="grid gap-1 text-[14px]">
              {owed.map((o) => <li key={o.name} className="flex justify-between"><span>{o.name.replace(/^Owed by /, "")}</span><Money minor={o.balance} currency={currency} /></li>)}
            </ul>
            <p className="mt-2 border-t border-line pt-2 text-right font-semibold"><Money minor={owed.reduce((s, o) => s + o.balance, 0n)} currency={currency} /></p>
          </div>
        )}
      </div>

      {shown.length > 1 && (
        <div className="pn-card mt-4 p-5" data-testid="channel-compare">
          <h3 className="mb-3 text-[15px] font-semibold">Channel comparison</h3>
          <ul className="grid gap-2">
            {[...shown].sort((a, b) => (b.sales > a.sales ? 1 : -1)).map((c) => (
              <li key={c.id} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-[13px]">
                <span className="truncate">{c.name}</span>
                <span className="h-3 rounded-full bg-sunken" aria-hidden>
                  <span className="block h-3 rounded-full" style={{ width: `${Number((c.sales * 1000n) / max) / 10}%`, background: c.color }} />
                </span>
                <span className="pn-num">{fmt(c.sales)} <span className="text-muted">· {fmt(c.profit)} profit</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {canPost && (
        <details className="mt-3 text-[13px]">
          <summary className="cursor-pointer text-brand-text">Show, hide or reorder cards</summary>
          <ul className="mt-2 grid max-w-[520px] gap-1">
            {cards.map((c, i) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-md border border-line px-3 py-1.5">
                <span className={hidden.has(c.id) ? "text-muted line-through" : ""}>{c.name}</span>
                <span className="flex gap-1">
                  {i > 0 && <ActionForm action={channelStateAction} hidden={{ id: c.id, name: c.name, op: "up" }} button="↑" inline className="pn-btn pn-btn-ghost pn-btn-sm" />}
                  {i < cards.length - 1 && <ActionForm action={channelStateAction} hidden={{ id: c.id, name: c.name, op: "down" }} button="↓" inline className="pn-btn pn-btn-ghost pn-btn-sm" />}
                  <ActionForm action={toggleChannelCardAction} hidden={{ id: c.id }} button={hidden.has(c.id) ? "Show" : "Hide"} inline className="pn-btn pn-btn-ghost pn-btn-sm" />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Sparkline({ values, color, label }: { values: bigint[]; color: string; label: string }) {
  const max = values.reduce((m, v) => (v > m ? v : m), 0n);
  const w = 200, h = 36;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (max > 0n ? Number((v * 1000n) / max) / 1000 : 0) * (h - 4) - 2}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-9 w-full" role="img" aria-label={label} preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
