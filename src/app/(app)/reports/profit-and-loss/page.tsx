import { requirePermission } from "@/lib/auth";
import { profitAndLoss } from "@/lib/ledger/service";
import { fiscalYearStart, formatDate, isoDate, parseISODate, todayISO } from "@/lib/dates";
import { Line, ReportShell, Section } from "@/components/report";

export const metadata = { title: "Profit and loss" };

export default async function PnLPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const to = parseISODate(sp.to) ?? parseISODate(todayISO())!;
  const from = parseISODate(sp.from) ?? fiscalYearStart(to, ctx.company.fiscalYearStartMonth);
  const pl = await profitAndLoss(ctx.company.id, from, to);
  return (
    <ReportShell
      title="Profit and loss"
      subtitle={`${formatDate(from)} to ${formatDate(to)}`}
      company={ctx.company.name}
      controls={
        <>
          <div><label className="pn-label" htmlFor="from">From</label><input id="from" name="from" type="date" defaultValue={isoDate(from)} className="pn-input" /></div>
          <div><label className="pn-label" htmlFor="to">To</label><input id="to" name="to" type="date" defaultValue={isoDate(to)} className="pn-input" /></div>
        </>
      }
    >
      <Section title="Income" rows={pl.income} total={pl.totalIncome} totalLabel="Total income" currency={cur} />
      <Section title="Expenses" rows={pl.expenses} total={pl.totalExpenses} totalLabel="Total expenses" currency={cur} />
      <Line label="Net income" value={pl.netIncome} currency={cur} strong big />
    </ReportShell>
  );
}
