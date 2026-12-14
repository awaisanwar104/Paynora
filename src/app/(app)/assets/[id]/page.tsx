import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { bookValue } from "@/lib/assets/service";
import { moneyAccounts } from "@/lib/documents/queries";
import { DEPOSIT_DETAIL_TYPES } from "@/lib/documents/shared";
import { Money, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { disposeAssetAction, undoDisposalAction } from "../actions";

export const metadata = { title: "Fixed asset" };

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const a = await db.fixedAsset.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { assetAccount: true, accumAccount: true, expenseAccount: true, charges: { include: { run: true }, orderBy: { run: { throughDate: "desc" } } } },
  });
  if (!a) notFound();
  const cur = ctx.company.currency;
  const post = ctx.can("ledger.post");
  const deposit = post && a.status === "ACTIVE" ? await moneyAccounts(ctx.company.id, DEPOSIT_DETAIL_TYPES) : [];
  const monthly = (a.cost - a.salvage) / BigInt(a.lifeMonths);
  const facts: [string, React.ReactNode][] = [
    ["Bought", formatDate(a.purchaseDate)], ["Cost", <Money key="c" minor={a.cost} currency={cur} />], ["Salvage value", <Money key="s" minor={a.salvage} currency={cur} />],
    ["Useful life", `${a.lifeMonths} months`], ["About per month", <Money key="m" minor={monthly} currency={cur} />],
    ["Depreciated", <Money key="d" minor={a.depreciated} currency={cur} />], ["Book value", <Money key="b" minor={bookValue(a)} currency={cur} />],
    ["Asset account", `${a.assetAccount.code} ${a.assetAccount.name}`], ["Accumulated", `${a.accumAccount.code} ${a.accumAccount.name}`], ["Expense", `${a.expenseAccount.code} ${a.expenseAccount.name}`],
  ];
  return (
    <>
      <PageHeader title={a.name} description={a.description ?? undefined} actions={<Link href="/assets" className="pn-btn pn-btn-secondary">All assets</Link>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="grid gap-6">
          <section className="pn-card p-6">
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
          <section className="pn-card p-6">
            <h2 className="mb-3 text-[18px]">Depreciation history</h2>
            {a.charges.length === 0 ? <p className="text-muted">None posted yet. Post it from the Fixed assets page.</p> : (
              <table className="pn-table"><thead><tr><th>Through</th><th className="pn-num">Amount</th></tr></thead>
                <tbody>{a.charges.map((c) => <tr key={c.id}><td>{formatDate(c.run.throughDate)}</td><td className="pn-num"><Money minor={c.amount} currency={cur} /></td></tr>)}</tbody>
              </table>
            )}
          </section>
        </div>
        {post && (
          <section className="pn-card h-fit p-6">
            {a.status === "ACTIVE" ? (
              <>
                <h2 className="mb-1 text-[18px]">Sell or scrap</h2>
                <p className="mb-4 text-[13px] text-muted">Post depreciation up to the sale first. The difference between the price and book value posts as a gain or loss.</p>
                <ActionForm action={disposeAssetAction} hidden={{ id: a.id }} button="Dispose of asset" confirmText={`Dispose of ${a.name}?`} className="pn-btn pn-btn-danger">
                  <div><label className="pn-label" htmlFor="d-date">Date</label><input className="pn-input" type="date" id="d-date" name="date" defaultValue={todayISO()} required /></div>
                  <div><label className="pn-label" htmlFor="d-proceeds">Sale price (0 if scrapped)</label><input className="pn-input" id="d-proceeds" name="proceeds" inputMode="decimal" placeholder="0" /></div>
                  <div><label className="pn-label" htmlFor="d-acct">Money went to</label><select className="pn-input" id="d-acct" name="depositAccountId">{deposit.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></div>
                </ActionForm>
              </>
            ) : (
              <>
                <h2 className="mb-1 text-[18px]">Disposed</h2>
                <p className="mb-4 text-muted">On {a.disposedAt && formatDate(a.disposedAt)}.{a.disposalEntryId && <> <Link href={`/journal/${a.disposalEntryId}`} className="text-brand-text hover:underline">View entry</Link></>}</p>
                <ActionForm action={undoDisposalAction} hidden={{ id: a.id }} button="Undo disposal" confirmText="Reverse the disposal entry?" />
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}
