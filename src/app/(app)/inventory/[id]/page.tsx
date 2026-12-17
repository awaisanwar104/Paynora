import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount, minorDigits } from "@/lib/money";
import { formatQuantity } from "@/lib/documents/calc";
import { formatDate, todayISO } from "@/lib/dates";
import { toLedgerDate } from "@/lib/ledger/validate";
import { Money, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { Attachments } from "@/components/attachments/attachments";
import {
  WRITE_OFF_REASONS, conditionLabel, depositAccounts, formatPercent, itemStatus, saleProfit, stockSourceAccounts,
} from "@/lib/inventory/selling";
import { SellerItemForm } from "../item-form";
import { StatusBadge } from "../status-badge";
import { SellForm } from "./sell-form";
import {
  addStockAction, archiveAction, deleteItemAction, listingsAction, sellAction, undoSaleAction, updateItemAction, writeOffAction,
} from "../actions";

export const metadata = { title: "Item" };

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function ItemPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; sold?: string; below?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cid = ctx.company.id, cur = ctx.company.currency;
  const item = await db.item.findFirst({
    where: { id, companyId: cid, type: "INVENTORY" },
    include: {
      listings: { include: { channel: true } },
      channelSales: { orderBy: { soldAt: "desc" }, include: { channel: true }, take: 200 },
      adjustments: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 50 },
    },
  });
  if (!item) notFound();
  const canPost = ctx.can("ledger.post");
  const [channels, deposits, sources] = await Promise.all([
    db.salesChannel.findMany({ where: { companyId: cid }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
    depositAccounts(cid), stockSourceAccounts(cid),
  ]);
  const active = channels.filter((c) => c.isActive);
  const posted = item.channelSales.filter((s) => s.status === "POSTED");
  const status = itemStatus(item, { listings: item.listings.length, sales: posted.length }, new Date());
  const listed = new Map(item.listings.map((l) => [l.channelId, l]));
  const avg = item.qtyOnHand > 0n ? (item.stockValue * 1000n) / item.qtyOnHand : null;
  const fmt = (m: bigint | null) => (m == null ? "" : formatAmount(m, cur));
  const justSold = sp.sold ? item.channelSales.find((s) => s.id === sp.sold) : undefined;
  const today = todayISO();
  const ageDays = Math.floor((toLedgerDate(new Date()).getTime() - (item.purchaseDate ?? item.createdAt).getTime()) / 86_400_000);

  return (
    <div className="max-w-[1000px]">
      <Link href="/inventory" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Inventory</Link>
      <PageHeader
        title={item.name}
        description={[item.sku && `SKU ${item.sku}`, item.brand, conditionLabel(item.condition), item.location && `📍 ${item.location}`].filter(Boolean).join(" · ") || undefined}
        actions={<StatusBadge status={status} />}
      />

      {sp.created && <p role="status" className="pn-alert pn-alert-success mb-6">Item added. You can add photos below.</p>}
      {justSold && (
        <p role="status" className="pn-alert pn-alert-success mb-6" data-testid="sold-banner">
          Sold {formatQuantity(justSold.quantity)} on {justSold.channel.name} for <Money minor={justSold.price} currency={cur} />{justSold.quantity !== 1000n && <> (<Money minor={(justSold.price * 1000n) / justSold.quantity} currency={cur} /> each)</>}. Profit after fees and shipping: <strong><Money minor={saleProfit(justSold)} currency={cur} /></strong>.
        </p>
      )}
      {sp.below && <p role="alert" className="pn-alert pn-alert-error mb-6">That&apos;s below your lowest price of {fmt(item.minPrice)}.</p>}
      {item.reservedFor && item.reservedUntil && item.reservedUntil >= toLedgerDate(new Date()) && (
        <p className="pn-alert mb-6 border border-warning/40 bg-warning-soft">Reserved for {item.reservedFor} until {formatDate(item.reservedUntil)}.</p>
      )}

      <section className="mb-6 grid gap-4 sm:grid-cols-4" aria-label="Stock">
        <Stat label="In stock" value={formatQuantity(item.qtyOnHand)} />
        <Stat label="Average cost" value={avg != null ? <Money minor={avg} currency={cur} /> : "—"} />
        <Stat label="Asking price" value={item.salesPrice != null ? <Money minor={item.salesPrice} currency={cur} /> : "No price"} />
        <Stat label="Days in stock" value={String(Math.max(0, ageDays))} />
      </section>

      {canPost && item.isActive && item.qtyOnHand > 0n && (
        <section id="sell" className="pn-card mb-6 scroll-mt-6 p-6" aria-labelledby="sell-h">
          <h2 id="sell-h" className="mb-4 text-[18px] font-semibold">Mark as sold</h2>
          <SellForm
            action={sellAction} itemId={item.id} currency={cur} minorDigits={minorDigits(cur)} today={today}
            defaultPrice={item.salesPrice != null ? formatAmount(item.salesPrice, cur).replace(/,/g, "") : ""} stockMilli={String(item.qtyOnHand)} stockValue={String(item.stockValue)} minPrice={item.minPrice != null ? String(item.minPrice) : null}
            channels={active.map((c) => ({ id: c.id, name: c.name, feeBasisPoints: c.feeBasisPoints, feeFixed: String(c.feeFixed), depositAccountId: c.depositAccountId }))}
            deposits={deposits.map((d) => ({ id: d.id, label: `${d.code} ${d.name}` }))}
          />
        </section>
      )}

      <section className="pn-card mb-6 p-6" aria-labelledby="list-h">
        <h2 id="list-h" className="mb-1 text-[18px] font-semibold">Where it&apos;s listed</h2>
        <p className="mb-4 text-[13px] text-muted">Tick every place it&apos;s up for sale. Add the link if you want to jump to it.</p>
        {channels.length === 0 ? <p className="text-[14px] text-muted">No sales channels yet. <Link className="text-brand-text underline" href="/inventory/channels">Add one</Link>.</p> : canPost ? (
          <ActionForm action={listingsAction} hidden={{ id: item.id }} button="Save listings">
            <div className="grid gap-2" data-testid="listing-ticks">
              {channels.filter((c) => c.isActive || listed.has(c.id)).map((c) => (
                <div key={c.id} className="grid items-center gap-2 sm:grid-cols-[220px_1fr]">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="channel" value={c.id} defaultChecked={listed.has(c.id)} />
                    <span className="size-2.5 rounded-full" style={{ background: c.color }} aria-hidden />{c.name}
                    {listed.get(c.id) && <span className="text-[12px] text-muted">since {formatDate(listed.get(c.id)!.listedAt)}</span>}
                  </label>
                  <input className="pn-input" name={`url_${c.id}`} type="url" placeholder="Listing link (optional)" defaultValue={listed.get(c.id)?.url ?? ""} aria-label={`${c.name} listing link`} />
                </div>
              ))}
            </div>
          </ActionForm>
        ) : (
          <ul className="flex flex-wrap gap-2">{item.listings.map((l) => <li key={l.id} className="rounded-full border border-line px-3 py-1 text-[13px]">{l.channel.name}</li>)}</ul>
        )}
      </section>

      <section className="pn-card mb-6 overflow-x-auto" aria-labelledby="sales-h">
        <h2 id="sales-h" className="px-6 pt-5 text-[18px] font-semibold">Sales</h2>
        {item.channelSales.length === 0 ? <p className="px-6 pb-5 pt-2 text-[14px] text-muted">Not sold yet.</p> : (
          <table className="pn-table mt-3" data-testid="item-sales">
            <thead><tr><th>When</th><th>Channel</th><th className="pn-num">Qty</th><th className="pn-num">Sold for</th><th className="pn-num">Fees</th><th className="pn-num">Profit</th><th>Buyer</th><th /></tr></thead>
            <tbody>
              {item.channelSales.map((s) => (
                <tr key={s.id} className={s.status === "VOID" ? "text-muted line-through" : ""}>
                  <td>{formatDate(s.soldAt)}</td>
                  <td>{s.channel.name}{s.orderNumber && <span className="block text-[12px] text-muted">#{s.orderNumber}</span>}</td>
                  <td className="pn-num">{formatQuantity(s.quantity)}</td>
                  <td className="pn-num"><Money minor={s.price} currency={cur} /></td>
                  <td className="pn-num"><Money minor={s.fees} currency={cur} /></td>
                  <td className="pn-num"><Money minor={saleProfit(s)} currency={cur} /></td>
                  <td>{s.buyer}</td>
                  <td className="whitespace-nowrap text-right">
                    <Link href={`/journal/${s.journalEntryId}`} className="text-[13px] text-brand-text underline">Entry</Link>
                    {canPost && s.status === "POSTED" && (
                      <span className="ml-2 inline-block"><ActionForm action={undoSaleAction} hidden={{ saleId: s.id }} button="Undo" inline className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Undo this sale? The entry is reversed and the stock comes back." /></span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {canPost && (
        <section id="details" className="pn-card mb-6 scroll-mt-6 p-6" aria-labelledby="edit-h">
          <h2 id="edit-h" className="mb-4 text-[18px] font-semibold">Details</h2>
          <SellerItemForm
            action={updateItemAction} currency={cur}
            item={{
              id: item.id, name: item.name, nicknames: item.nicknames ?? "", sku: item.sku ?? "", barcode: item.barcode ?? "", category: item.category ?? "",
              brand: item.brand ?? "", condition: item.condition ?? "", description: item.description ?? "", salesPrice: fmt(item.salesPrice).replace(/,/g, ""),
              retailPrice: fmt(item.retailPrice).replace(/,/g, ""), minPrice: fmt(item.minPrice).replace(/,/g, ""), purchaseCost: fmt(item.purchaseCost).replace(/,/g, ""),
              location: item.location ?? "", supplierName: item.supplierName ?? "", purchaseDate: iso(item.purchaseDate), notes: item.notes ?? "",
              reorderPoint: item.reorderPoint != null ? formatQuantity(item.reorderPoint) : "", reservedFor: item.reservedFor ?? "", reservedUntil: iso(item.reservedUntil),
            }}
          />
        </section>
      )}

      <section className="pn-card mb-6 p-6" aria-labelledby="photos-h">
        <h2 id="photos-h" className="mb-4 text-[18px] font-semibold">Photos and files</h2>
        <Attachments companyId={cid} kind="item" id={item.id} canEdit={canPost} />
      </section>

      {canPost && (
        <section className="mb-6 grid gap-6 md:grid-cols-2">
          <div className="pn-card p-6">
            <h2 className="mb-3 text-[16px] font-semibold">Add stock</h2>
            <ActionForm action={addStockAction} hidden={{ id: item.id }} button="Add stock">
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="pn-label" htmlFor="as-q">Quantity</label><input className="pn-input" id="as-q" name="quantity" inputMode="decimal" defaultValue="1" required /></div>
                <div><label className="pn-label" htmlFor="as-c">Cost each</label><input className="pn-input" id="as-c" name="unitCost" inputMode="decimal" defaultValue={fmt(item.purchaseCost).replace(/,/g, "")} /></div>
                <div><label className="pn-label" htmlFor="as-d">Date</label><input className="pn-input" id="as-d" name="date" type="date" defaultValue={today} /></div>
                <div><label className="pn-label" htmlFor="as-s">Paid for from</label>
                  <select className="pn-input" id="as-s" name="source"><option value="opening">Already owned</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select>
                </div>
              </div>
            </ActionForm>
          </div>
          {item.qtyOnHand > 0n && (
            <div className="pn-card p-6">
              <h2 className="mb-3 text-[16px] font-semibold">Write off</h2>
              <p className="mb-3 text-[13px] text-muted">Lost, damaged or given away. Its cost is posted as a loss.</p>
              <ActionForm action={writeOffAction} hidden={{ id: item.id }} button="Write off" confirmText="Write this stock off?">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><label className="pn-label" htmlFor="wo-r">Reason</label><select className="pn-input" id="wo-r" name="reason">{WRITE_OFF_REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
                  <div><label className="pn-label" htmlFor="wo-q">Quantity</label><input className="pn-input" id="wo-q" name="quantity" inputMode="decimal" placeholder={`All (${formatQuantity(item.qtyOnHand)})`} /></div>
                </div>
              </ActionForm>
            </div>
          )}
        </section>
      )}

      {item.adjustments.length > 0 && (
        <section className="pn-card mb-6 overflow-x-auto" aria-labelledby="hist-h">
          <h2 id="hist-h" className="px-6 pt-5 text-[16px] font-semibold">Stock history</h2>
          <table className="pn-table mt-3">
            <thead><tr><th>Date</th><th>What</th><th className="pn-num">Qty</th><th className="pn-num">Value</th><th /></tr></thead>
            <tbody>{item.adjustments.map((a) => (
              <tr key={a.id} className={a.status === "VOID" ? "text-muted line-through" : ""}>
                <td>{formatDate(a.date)}</td><td>{a.memo}</td><td className="pn-num">{formatQuantity(a.quantityDelta)}</td>
                <td className="pn-num"><Money minor={a.valueDelta} currency={cur} /></td>
                <td className="text-right"><Link href={`/journal/${a.journalEntryId}`} className="text-[13px] text-brand-text underline">Entry</Link></td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}

      {canPost && (
        <section className="pn-card p-6" aria-labelledby="remove-h">
          <h2 id="remove-h" className="mb-2 text-[16px] font-semibold">Remove</h2>
          <p className="mb-4 text-[13px] text-muted">Archiving hides it but keeps its history. Delete only works for items that were never sold or used on an invoice, bill or other document.</p>
          <div className="flex flex-wrap gap-3">
            <ActionForm action={archiveAction} hidden={{ id: item.id, archive: item.isActive ? "1" : "0" }} button={item.isActive ? "Archive" : "Restore"} inline />
            <ActionForm action={deleteItemAction} hidden={{ id: item.id }} button="Delete" inline className="pn-btn pn-btn-ghost text-danger" confirmText={`Delete ${item.name} for good?`} />
          </div>
          {channels.some((c) => c.feeBasisPoints || c.feeFixed) && (
            <p className="mt-4 text-[12px] text-muted">Channel fees: {active.map((c) => `${c.name} ${formatPercent(c.feeBasisPoints)}${c.feeFixed ? ` + ${formatAmount(c.feeFixed, cur)}` : ""}`).join(" · ")}</p>
          )}
        </section>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="pn-card p-4">
      <p className="text-[12px] font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-[20px] font-semibold">{value}</p>
    </div>
  );
}
