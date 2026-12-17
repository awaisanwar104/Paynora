import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { formatQuantity } from "@/lib/documents/calc";
import { toLedgerDate } from "@/lib/ledger/validate";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { activeChannels, itemStatus, searchWhere, type ItemStatus } from "@/lib/inventory/selling";
import { change, inventorySummary } from "@/lib/inventory/stats";
import { BulkBar, SelectAll } from "./bulk-bar";
import { StatusBadge } from "./status-badge";

export const metadata = { title: "Inventory" };

const VIEWS: Record<string, string> = {
  all: "All in stock", listed: "Listed", "not-listed": "Not listed anywhere", reserved: "Reserved", slow: "Slow movers",
  missing: "Missing details", low: "Low stock", sold: "Sold out", archived: "Archived", everything: "Everything",
};
const DAY = 86_400_000;

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string; view?: string; channel?: string; sort?: string; deleted?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cid = ctx.company.id, cur = ctx.company.currency;
  const now = new Date(), today = toLedgerDate(now);
  const view = sp.view && VIEWS[sp.view] ? sp.view : "all";
  const q = sp.q?.trim() ?? "";
  const [sum, channels] = await Promise.all([inventorySummary(cid, now), activeChannels(cid)]);
  const slowCutoff = new Date(today.getTime() - sum.slowDays * DAY);

  const where: Prisma.ItemWhereInput = {
    companyId: cid, type: "INVENTORY",
    ...(view === "archived" ? { isActive: false } : view === "everything" ? {} : { isActive: true }),
    ...(["all", "listed", "not-listed", "reserved", "slow", "missing", "low"].includes(view) ? { qtyOnHand: { gt: 0 } } : {}),
    ...(view === "sold" ? { qtyOnHand: { lte: 0 } } : {}),
    ...(view === "listed" ? { listings: { some: {} } } : {}),
    ...(view === "not-listed" ? { listings: { none: {} } } : {}),
    ...(view === "reserved" ? { reservedUntil: { gte: today } } : {}),
    ...(view === "slow" ? { OR: [{ purchaseDate: { lt: slowCutoff } }, { purchaseDate: null, createdAt: { lt: slowCutoff } }] } : {}),
    ...(sp.channel ? { listings: { some: { channelId: sp.channel } } } : {}),
    ...(q ? searchWhere(q) : {}),
  };
  const orderBy: Prisma.ItemOrderByWithRelationInput[] =
    sp.sort === "price" ? [{ salesPrice: { sort: "desc", nulls: "last" } }] : sp.sort === "location" ? [{ location: { sort: "asc", nulls: "last" } }, { name: "asc" }]
      : sp.sort === "oldest" ? [{ purchaseDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] : sp.sort === "name" ? [{ name: "asc" }] : [{ createdAt: "desc" }];
  let items = await db.item.findMany({
    where, orderBy, take: 500,
    include: { listings: { select: { channelId: true } }, _count: { select: { channelSales: true } } },
  });
  const photos = new Map((await db.attachment.findMany({
    where: { companyId: cid, entityType: "item", entityId: { in: items.map((i) => i.id) }, mimeType: { in: ["image/jpeg", "image/png", "image/webp", "image/gif"] } },
    orderBy: { createdAt: "asc" }, select: { id: true, entityId: true },
  })).reverse().map((a) => [a.entityId, a.id]));
  if (view === "missing") items = items.filter((i) => i.salesPrice == null || !i.location || !photos.has(i.id));
  if (view === "low") items = items.filter((i) => i.reorderPoint != null && i.qtyOnHand <= i.reorderPoint);
  const chName = new Map(channels.map((c) => [c.id, c]));
  const canPost = ctx.can("ledger.post");
  const pct = change(sum.month.sales, sum.last.sales);
  const link = (v: string) => `/inventory?view=${v}`;

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Everything you have to sell, where it's listed, and where it is on the shelf."
        actions={canPost && <><Link href="/inventory/import" className="pn-btn pn-btn-secondary">Import CSV</Link><Link href="/inventory/new" className="pn-btn pn-btn-primary">Add item</Link></>}
      />
      {sp.deleted && <p role="status" className="pn-alert pn-alert-success mb-6">Item deleted.</p>}
      {channels.length === 0 && canPost && (
        <p className="pn-alert mb-6 border border-line bg-surface">Add the places you sell (eBay, Facebook, a shop…) in <Link href="/inventory/channels" className="text-brand-text underline">Sales channels</Link>. They become tick boxes on every item and cards on your dashboard.</p>
      )}

      <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6" data-testid="inventory-cards">
        <Card href={link("all")} label="Total items" value={sum.products.toLocaleString()} note={`${formatQuantity(sum.units)} units in stock`} />
        <Card href={link("all")} label="Stock value (cost)" value={<Money minor={sum.atCost} currency={cur} />} note="What you paid" />
        <Card href={link("all")} label="Value at asking price" value={<Money minor={sum.atAsk} currency={cur} />} note={<>Expected profit <Money minor={sum.expectedProfit} currency={cur} /></>} />
        <Card href={link("listed")} label="Listed" value={sum.listed.toLocaleString()} note={<>{sum.notListed} not listed anywhere</>} />
        <Card href="/inventory/sold" label="Sold this month" value={<Money minor={sum.month.sales} currency={cur} />}
          note={<>{formatQuantity(sum.month.units)} sold · profit <Money minor={sum.month.profit} currency={cur} />{pct != null && <span className={pct >= 0 ? " text-success" : " text-danger"}> · {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}%</span>}</>} />
        <Card href={link("low")} label="Low stock" value={sum.low.toLocaleString()} note="At or below reorder point" tone={sum.low ? "warn" : undefined} />
      </section>

      <section aria-label="Needs attention" className="mt-4 flex flex-wrap gap-2" data-testid="inventory-alerts">
        <Alert href={link("not-listed")} n={sum.notListed} label="not listed anywhere" />
        <Alert href={link("slow")} n={sum.slow} label={`in stock over ${sum.slowDays} days`} />
        <Alert href={link("missing")} n={sum.missing} label="missing a photo, price or location" />
        <Alert href="/inventory/sold?below=1" n={sum.belowMin} label="sold below lowest price this month" />
        <Alert href={link("reserved")} n={sum.reserved} label="reserved for a buyer" />
      </section>

      <form className="mt-6 mb-4 flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-[240px] flex-1">
          <label className="pn-label" htmlFor="inv-q">Search</label>
          <input id="inv-q" name="q" defaultValue={q} placeholder="Name, nickname, SKU, barcode or shelf" className="pn-input" />
        </div>
        <div><label className="pn-label" htmlFor="inv-view">Show</label>
          <select id="inv-view" name="view" defaultValue={view} className="pn-input">{Object.entries(VIEWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {channels.length > 0 && (
          <div><label className="pn-label" htmlFor="inv-ch">Listed on</label>
            <select id="inv-ch" name="channel" defaultValue={sp.channel ?? ""} className="pn-input"><option value="">Any channel</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        )}
        <div><label className="pn-label" htmlFor="inv-sort">Sort</label>
          <select id="inv-sort" name="sort" defaultValue={sp.sort ?? ""} className="pn-input"><option value="">Newest first</option><option value="oldest">Oldest stock first</option><option value="name">Name</option><option value="price">Price</option><option value="location">Location</option></select></div>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>

      {items.length === 0 ? (
        <EmptyState title={q || view !== "all" ? "Nothing matches" : "No items yet"}>
          {!q && view === "all" && canPost && <div className="mt-4 flex justify-center gap-2"><Link href="/inventory/new" className="pn-btn pn-btn-primary">Add an item</Link><Link href="/inventory/import" className="pn-btn pn-btn-secondary">Import a CSV file</Link></div>}
        </EmptyState>
      ) : (
        <>
          {canPost && <BulkBar channels={channels.map((c) => ({ id: c.id, name: c.name }))} />}
          <div className="pn-card overflow-x-auto">
            <table className="pn-table" data-testid="inventory-table">
              <thead>
                <tr>
                  {canPost && <th className="w-8"><SelectAll /></th>}
                  <th>Item</th><th>Status</th><th>Location</th><th>Listed on</th><th className="pn-num">Qty</th><th className="pn-num">Cost</th><th className="pn-num">Price</th><th className="pn-num">Days</th><th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const st: ItemStatus = itemStatus(i, { listings: i.listings.length, sales: i._count.channelSales }, now);
                  const days = Math.max(0, Math.floor((today.getTime() - (i.purchaseDate ?? i.createdAt).getTime()) / DAY));
                  const photo = photos.get(i.id);
                  const unit = i.qtyOnHand > 0n ? (i.stockValue * 1000n) / i.qtyOnHand : i.purchaseCost;
                  return (
                    <tr key={i.id} className={i.isActive ? "" : "opacity-60"}>
                      {canPost && <td><input type="checkbox" name="ids" value={i.id} form="bulk" aria-label={`Select ${i.name}`} /></td>}
                      <td>
                        <div className="flex items-center gap-3">
                          <Link href={`/inventory/${i.id}`} tabIndex={-1} aria-hidden className="shrink-0">
                            {photo
                              ? <img src={`/api/attachments/${photo}`} alt="" className="size-10 rounded-md border border-line object-cover" loading="lazy" />
                              : <span className="grid size-10 place-items-center rounded-md border border-dashed border-line text-center text-[10px] leading-tight text-muted">No photo</span>}
                          </Link>
                          <div className="min-w-0">
                            <Link href={`/inventory/${i.id}`} className="font-medium text-brand-text underline-offset-2 hover:underline">{i.name}</Link>
                            <div className="truncate text-[12px] text-muted">{[i.sku, i.nicknames].filter(Boolean).join(" · ")}</div>
                          </div>
                        </div>
                      </td>
                      <td><StatusBadge status={st} /></td>
                      <td className="text-muted">{i.location}</td>
                      <td>
                        <span className="flex flex-wrap gap-1">
                          {i.listings.map((l) => { const c = chName.get(l.channelId); return c ? <span key={l.channelId} className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ background: c.color }}>{c.name}</span> : null; })}
                        </span>
                      </td>
                      <td className="pn-num">{formatQuantity(i.qtyOnHand)}</td>
                      <td className="pn-num text-muted">{unit != null ? formatAmount(unit, cur, { symbol: true }) : ""}</td>
                      <td className="pn-num">{i.salesPrice != null ? <Money minor={i.salesPrice} currency={cur} /> : <span className="text-warning">No price</span>}</td>
                      <td className={`pn-num ${days >= sum.slowDays && i.qtyOnHand > 0n ? "text-warning" : "text-muted"}`}>{days}</td>
                      <td className="text-right">
                        <span className="inline-flex gap-1.5 whitespace-nowrap">
                          {canPost && i.isActive && i.qtyOnHand > 0n && channels.length > 0 && (
                            <Link href={`/inventory/${i.id}#sell`} className="pn-btn pn-btn-primary pn-btn-sm" aria-label={`Mark ${i.name} as sold`}>Mark as sold</Link>
                          )}
                          <Link href={`/inventory/${i.id}${canPost ? "#details" : ""}`} className="pn-btn pn-btn-secondary pn-btn-sm" aria-label={`${canPost ? "Edit details of" : "Open"} ${i.name}`}>{canPost ? "Edit details" : "Open"}</Link>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {items.length === 500 && <p className="mt-2 text-[13px] text-muted">Showing the first 500. Search or filter to narrow it down.</p>}
        </>
      )}
    </>
  );
}

function Card({ href, label, value, note, tone }: { href: string; label: string; value: React.ReactNode; note?: React.ReactNode; tone?: "warn" }) {
  return (
    <Link href={href} className={`pn-card grid gap-1 p-5 transition-shadow hover:shadow-md ${tone === "warn" ? "border-l-4 border-warning" : ""}`}>
      <span className="text-[13px] font-medium text-muted">{label}</span>
      <span className="text-[24px] font-semibold leading-[32px] tracking-tight">{value}</span>
      {note && <span className="text-[12px] text-muted">{note}</span>}
    </Link>
  );
}

function Alert({ href, n, label }: { href: string; n: number; label: string }) {
  if (n === 0) return null;
  return <Link href={href} className="rounded-full border border-warning/40 bg-warning-soft px-3 py-1 text-[13px] font-medium text-warning hover:underline"><strong>{n}</strong> {label}</Link>;
}

