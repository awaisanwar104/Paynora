import { requirePermission } from "@/lib/auth";
import { balanceSheet } from "@/lib/ledger/service";
import { fiscalYearStart, formatDate, parseISODate, todayISO } from "@/lib/dates";
import { Line, ReportShell, Section } from "@/components/report";

export const metadata = { title: "Balance sheet" };

export default async function BalanceSheetPage({ searchParams }: { searchParams: Promise<{ asOf?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const asOfStr = parseISODate(sp.asOf) ? sp.asOf! : todayISO();
  const asOf = parseISODate(asOfStr)!;
  const bs = await balanceSheet(ctx.company.id, asOf, fiscalYearStart(asOf, ctx.company.fiscalYearStartMonth));
  return (
    <ReportShell
      title="Balance sheet"
      subtitle={`As of ${formatDate(asOf)}`}
      company={ctx.company.name}
      controls={<div><label className="pn-label" htmlFor="asOf">As of</label><input id="asOf" name="asOf" type="date" defaultValue={asOfStr} className="pn-input" /></div>}
    >
      <Section title="Assets" rows={bs.assets} total={bs.totalAssets} totalLabel="Total assets" currency={cur} />
      <Section title="Liabilities" rows={bs.liabilities} total={bs.totalLiabilities} totalLabel="Total liabilities" currency={cur} />
      <Section
        title="Equity"
        rows={[
          ...bs.equity,
          { id: "prior", code: "", name: "Retained earnings (prior years)", balance: bs.priorEarnings },
          { id: "current", code: "", name: "Net income (this fiscal year)", balance: bs.currentEarnings },
        ]}
        total={bs.totalEquity}
        totalLabel="Total equity"
        currency={cur}
      />
      <Line label="Total liabilities and equity" value={bs.totalLiabilities + bs.totalEquity} currency={cur} strong big />
      <p className="mt-4 text-center">
        {bs.balanced ? <span className="pn-badge pn-badge-success">Assets equal liabilities plus equity</span>
          : <span className="pn-badge pn-badge-danger">Out of balance. Contact support.</span>}
      </p>
    </ReportShell>
  );
}
