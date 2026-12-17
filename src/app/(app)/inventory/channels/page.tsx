import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { depositAccounts, formatPercent } from "@/lib/inventory/selling";
import { channelStateAction, saveChannelAction } from "../actions";
import { ChannelForm } from "./channel-form";

export const metadata = { title: "Sales channels" };

export default async function ChannelsPage() {
  const ctx = await requirePermission("ledger.view");
  const cid = ctx.company.id, cur = ctx.company.currency;
  const [channels, deposits] = await Promise.all([
    db.salesChannel.findMany({
      where: { companyId: cid }, orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: { depositAccount: { select: { name: true } }, _count: { select: { listings: true, sales: { where: { status: "POSTED" } } } } },
    }),
    depositAccounts(cid),
  ]);
  const canPost = ctx.can("ledger.post");
  const depOpts = deposits.map((d) => ({ id: d.id, label: `${d.code} ${d.name}` }));
  const money = (m: bigint) => formatAmount(m, cur).replace(/,/g, "");
  const pct = (bp: number) => (bp ? formatPercent(bp).replace("%", "") : "");

  return (
    <>
      <PageHeader title="Sales channels" description="The places you sell. Each one becomes a tick box on every item and a card on your dashboard." />
      {canPost && (
        <section className="pn-card mb-6 p-6" aria-labelledby="add-ch">
          <h2 id="add-ch" className="mb-4 text-[18px] font-semibold">Add a channel</h2>
          <ChannelForm action={saveChannelAction} deposits={depOpts} button="Add channel" colorIndex={channels.length} />
        </section>
      )}
      {channels.length === 0 ? <EmptyState title="No channels yet"><p className="mt-2 text-muted">Add eBay, Facebook Marketplace, Amazon, your shop — wherever you sell.</p></EmptyState> : (
        <ul className="grid gap-4" data-testid="channel-list">
          {channels.map((c, i) => (
            <li key={c.id} className={`pn-card p-5 ${c.isActive ? "" : "opacity-70"}`} data-testid="channel-row">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="size-4 rounded-full" style={{ background: c.color }} aria-hidden />
                  <h3 className="text-[16px] font-semibold">{c.name}</h3>
                  {!c.isActive && <span className="rounded-full bg-sunken px-2 py-0.5 text-[12px] text-muted">Hidden</span>}
                  <span className="text-[13px] text-muted">
                    {formatPercent(c.feeBasisPoints)}{c.feeFixed ? ` + ${formatAmount(c.feeFixed, cur)}` : ""} fees · {c._count.listings} listed · {c._count.sales} sold
                    {c.depositAccount && ` · money to ${c.depositAccount.name}`}
                  </span>
                </div>
                {canPost && (
                  <div className="flex flex-wrap gap-1">
                    {i > 0 && <ActionForm action={channelStateAction} hidden={{ id: c.id, name: c.name, op: "up" }} button="↑ Up" inline className="pn-btn pn-btn-ghost pn-btn-sm" />}
                    {i < channels.length - 1 && <ActionForm action={channelStateAction} hidden={{ id: c.id, name: c.name, op: "down" }} button="↓ Down" inline className="pn-btn pn-btn-ghost pn-btn-sm" />}
                    <ActionForm action={channelStateAction} hidden={{ id: c.id, name: c.name, op: c.isActive ? "hide" : "show" }} button={c.isActive ? "Hide" : "Show"} inline className="pn-btn pn-btn-ghost pn-btn-sm" />
                    {c._count.sales === 0 && <ActionForm action={channelStateAction} hidden={{ id: c.id, name: c.name, op: "delete" }} button="Delete" inline className="pn-btn pn-btn-ghost pn-btn-sm text-danger" confirmText={`Delete ${c.name}? Its tick boxes come off every item.`} />}
                  </div>
                )}
              </div>
              {canPost && (
                <details>
                  <summary className="cursor-pointer text-[13px] text-brand-text">Edit {c.name}</summary>
                  <div className="mt-3">
                    <ChannelForm action={saveChannelAction} deposits={depOpts} button="Save"
                      values={{ id: c.id, name: c.name, color: c.color, feePercent: pct(c.feeBasisPoints), feeFixed: c.feeFixed ? money(c.feeFixed) : "", deposit: c.depositAccountId ?? "" }} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
