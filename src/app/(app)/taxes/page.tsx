import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fiscalYearStart, formatDate, isoDate, parseISODate } from "@/lib/dates";
import { formatRate } from "@/lib/documents/calc";
import { accountBalances } from "@/lib/ledger/service";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { TaxRateForm } from "./rate-form";
import { toggleTaxRateAction } from "./actions";

export const metadata = { title: "Sales tax" };

export default async function TaxesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const today = new Date();
  const from = parseISODate(sp.from) ?? fiscalYearStart(today, ctx.company.fiscalYearStartMonth);
  const to = parseISODate(sp.to) ?? today;
  const [rates, collected, liabilities] = await Promise.all([
    db.taxRate.findMany({ where: { companyId: ctx.company.id }, include: { account: { select: { name: true } } }, orderBy: { name: "asc" } }),
    db.invoiceLine.groupBy({
      by: ["taxRateId"],
      where: { taxRateId: { not: null }, invoice: { companyId: ctx.company.id, status: "POSTED", date: { gte: from, lte: to } } },
      _sum: { taxAmount: true, amount: true },
    }),
    db.account.findMany({ where: { companyId: ctx.company.id, type: "LIABILITY", isActive: true }, select: { id: true, code: true, name: true, detailType: true }, orderBy: { code: "asc" } }),
  ]);
  const byRate = new Map(collected.map((c) => [c.taxRateId, c._sum]));
  const taxAccountIds = new Set(rates.map((r) => r.accountId));
  const balances = (await accountBalances(ctx.company.id)).filter((b) => taxAccountIds.has(b.id) || b.detailType === "Tax payable");
  const owed = balances.reduce((s, b) => s + b.balance, 0n);

  return (
    <>
      <PageHeader title="Sales tax" description="Set your tax rates, see what you've collected, and what you owe." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="pn-card p-5">
          <p className="text-[13px] font-medium text-muted">Sales tax owed now</p>
          <p className="mt-1 text-[26px] font-semibold"><Money minor={owed} currency={cur} /></p>
          <p className="mt-1 text-[13px] text-muted">{balances.map((b) => b.name).join(", ")}</p>
        </div>
        <div className="pn-card p-5">
          <p className="text-[13px] font-medium text-muted">Collected {formatDate(from)} – {formatDate(to)}</p>
          <p className="mt-1 text-[26px] font-semibold"><Money minor={collected.reduce((s, c) => s + (c._sum.taxAmount ?? 0n), 0n)} currency={cur} /></p>
          <p className="mt-1 text-[13px] text-muted">From invoices in the period</p>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <section className="pn-card overflow-hidden content-start">
          <form className="flex flex-wrap items-end gap-3 px-5 pt-4">
            <h2 className="mr-auto text-[16px]">Tax rates</h2>
            <input type="date" name="from" defaultValue={isoDate(from)} className="pn-input w-auto" aria-label="From" />
            <input type="date" name="to" defaultValue={isoDate(to)} className="pn-input w-auto" aria-label="To" />
            <button className="pn-btn pn-btn-secondary">Apply</button>
          </form>
          {rates.length === 0 ? <div className="p-5"><EmptyState title="No tax rates yet">Add the rates you charge. Then pick them on invoice lines.</EmptyState></div> : (
            <table className="pn-table mt-4">
              <thead><tr><th>Name</th><th className="pn-num">Rate</th><th>Account</th><th className="pn-num">Taxable sales</th><th className="pn-num">Tax collected</th><th /></tr></thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.id} className={r.isActive ? "" : "opacity-60"}>
                    <td className="font-medium">{r.name}{!r.isActive && <span className="pn-badge pn-badge-neutral ml-2">Inactive</span>}</td>
                    <td className="pn-num">{formatRate(r.rateBps)}</td>
                    <td className="text-muted">{r.account.name}</td>
                    <td className="pn-num"><Money minor={byRate.get(r.id)?.amount ?? 0n} currency={cur} /></td>
                    <td className="pn-num"><Money minor={byRate.get(r.id)?.taxAmount ?? 0n} currency={cur} /></td>
                    <td className="text-right">
                      {ctx.can("accounts.manage") && (
                        <form action={toggleTaxRateAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="pn-btn pn-btn-ghost pn-btn-sm">{r.isActive ? "Make inactive" : "Reactivate"}</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {ctx.can("accounts.manage") && (
          <section className="pn-card content-start p-6">
            <h2 className="mb-4 text-[16px]">Add a tax rate</h2>
            <TaxRateForm accounts={liabilities.map((a) => ({ ...a, isDefault: a.detailType === "Tax payable" }))} />
            <p className="mt-4 text-[13px] text-muted">When you pay the tax you owe, post a journal entry that debits the tax account and credits your bank. Paynora doesn&apos;t prepare or file tax returns.</p>
          </section>
        )}
      </div>
    </>
  );
}
