import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatFxRate } from "@/lib/fx";
import { moneyAccounts } from "@/lib/documents/queries";
import { DEPOSIT_DETAIL_TYPES } from "@/lib/documents/shared";
import { Money, PageHeader } from "@/components/page-header";
import { SpendLines } from "@/components/docs/spend-detail";
import { VoidForm } from "@/components/docs/void-form";
import { ActionForm } from "@/components/docs/action-form";
import { applyVendorCreditAction, removeVendorCreditApplicationAction, vendorRefundAction, voidVendorCreditAction, voidVendorRefundAction } from "../../doc-actions";
import { Attachments } from "@/components/attachments/attachments";

export default async function VendorCreditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const vc = await db.vendorCredit.findFirst({
    where: { id, companyId: ctx.company.id },
    include: {
      vendor: { select: { id: true, displayName: true } },
      lines: { orderBy: { position: "asc" }, include: { account: { select: { code: true, name: true } } } },
      applications: { include: { bill: { select: { id: true, billNumber: true, date: true } } }, orderBy: { date: "asc" } },
      refunds: { include: { account: { select: { name: true } } }, orderBy: { date: "asc" } },
    },
  });
  if (!vc) notFound();
  const cur = vc.currency, home = ctx.company.currency;
  const left = vc.total - vc.amountUsed;
  const canPost = ctx.can("ledger.post") && vc.status === "POSTED";
  const [bills, banks] = canPost && left > 0n ? await Promise.all([
    db.bill.findMany({ where: { companyId: ctx.company.id, vendorId: vc.vendorId, status: "POSTED" }, orderBy: [{ dueDate: "asc" }] }).then((xs) => xs.filter((b) => b.amountPaid < b.total)),
    moneyAccounts(ctx.company.id, DEPOSIT_DETAIL_TYPES),
  ]) : [[], []];
  const m = (v: bigint) => formatAmount(v, cur);
  return (
    <>
      <Link href="/expenses/credits" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Vendor credits</Link>
      <PageHeader title={`Credit from ${vc.vendor.displayName}`} description={<span>{vc.reference ? `No. ${vc.reference} · ` : ""}{formatDate(vc.date)} · <span className="font-medium">{m(left)} {cur}</span> unused</span>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Vendor credit saved: you owe this vendor less.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Vendor credit voided.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="grid content-start gap-6">
          {cur !== home && <p className="pn-card p-4 text-[13px] text-muted">In {cur}, posted at 1 {cur} = {formatFxRate(vc.fxRate)} {home}: <Money minor={vc.homeTotal} currency={home} /> in your books.</p>}
          <SpendLines lines={vc.lines} total={vc.total} currency={cur} />
          {vc.memo && <p className="pn-card whitespace-pre-line p-5 text-muted">{vc.memo}</p>}
          <Link href={`/journal/${vc.journalEntryId}`} className="text-[13px] text-brand-text underline">View journal entry</Link>
        </div>
        <aside className="grid content-start gap-6">
          {bills.length > 0 && (
            <section className="pn-card p-5">
              <h2 className="mb-3 text-[16px]">Apply to bills</h2>
              <ActionForm action={applyVendorCreditAction} hidden={{ id: vc.id, currency: cur }} button="Apply credit" className="pn-btn pn-btn-primary">
                <div><label className="pn-label" htmlFor="adate">Date</label><input className="pn-input" type="date" id="adate" name="date" defaultValue={todayISO()} /></div>
                {bills.map((b) => (
                  <div key={b.id} className="grid grid-cols-[1fr_130px] items-center gap-3">
                    <label htmlFor={`amt_${b.id}`} className="text-[14px]">{b.billNumber ? `Bill ${b.billNumber}` : `Bill of ${formatDate(b.date)}`} <span className="text-muted">· {m(b.total - b.amountPaid)} open</span></label>
                    <input className="pn-input text-right" id={`amt_${b.id}`} name={`amt_${b.id}`} inputMode="decimal" placeholder="0.00" />
                  </div>
                ))}
              </ActionForm>
            </section>
          )}
          {canPost && left > 0n && (
            <section className="pn-card p-5">
              <h2 className="mb-3 text-[16px]">Vendor refunded you</h2>
              <ActionForm action={vendorRefundAction} hidden={{ id: vc.id, currency: cur }} button="Record refund">
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="pn-label" htmlFor="rdate">Date</label><input className="pn-input" type="date" id="rdate" name="date" defaultValue={todayISO()} /></div>
                  <div><label className="pn-label" htmlFor="ramount">Amount ({cur})</label><input className="pn-input text-right" id="ramount" name="amount" defaultValue={m(left)} /></div>
                </div>
                <div><label className="pn-label" htmlFor="raccount">Deposited to</label><select className="pn-input" id="raccount" name="accountId">{banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></div>
                {cur !== home && <div><label className="pn-label" htmlFor="rfx">Exchange rate ({home} for 1 {cur})</label><input className="pn-input" id="rfx" name="fxRate" placeholder="Blank uses the saved rate" /></div>}
              </ActionForm>
            </section>
          )}
          {(vc.applications.length > 0 || vc.refunds.length > 0) && (
            <section className="pn-card p-5">
              <h2 className="text-[16px]">Where it went</h2>
              <ul className="mt-3 grid gap-3 text-[14px]">
                {vc.applications.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{formatDate(a.date)} · <Link className="text-brand-text underline" href={`/expenses/bills/${a.bill.id}`}>{a.bill.billNumber ? `Bill ${a.bill.billNumber}` : "Bill"}</Link></span>
                    <span className="flex items-center gap-2"><Money minor={a.amount} currency={cur} />{ctx.can("ledger.post") && <ActionForm inline action={removeVendorCreditApplicationAction} hidden={{ id: a.id }} button="Remove" className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Take this credit off the bill?" />}</span>
                  </li>
                ))}
                {vc.refunds.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center justify-between gap-2 ${r.status === "VOID" ? "opacity-60" : ""}`}>
                    <span>{formatDate(r.date)} · Refund into {r.account.name}{r.status === "VOID" ? " (void)" : ""}</span>
                    <span className="flex items-center gap-2"><Money minor={r.amount} currency={cur} />{ctx.can("ledger.post") && r.status === "POSTED" && <ActionForm inline action={voidVendorRefundAction} hidden={{ id: r.id }} button="Void" className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Void this refund?" />}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {canPost && (vc.amountUsed === 0n
            ? <VoidForm id={vc.id} action={voidVendorCreditAction} what="vendor credit" />
            : <p className="pn-card p-5 text-[13px] text-muted">To void this credit, first remove what was applied and void any refunds.</p>)}
          <Attachments companyId={ctx.company.id} kind="vendor-credit" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
