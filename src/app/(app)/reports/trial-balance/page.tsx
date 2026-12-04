import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { trialBalance } from "@/lib/ledger/service";
import { formatDate, parseISODate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { ReportShell } from "@/components/report";

export const metadata = { title: "Trial balance" };

export default async function TrialBalancePage({ searchParams }: { searchParams: Promise<{ asOf?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const asOfStr = parseISODate(sp.asOf) ? sp.asOf! : todayISO();
  const tb = await trialBalance(ctx.company.id, parseISODate(asOfStr)!);
  return (
    <ReportShell
      title="Trial balance"
      subtitle={`As of ${formatDate(asOfStr)}`}
      company={ctx.company.name}
      controls={<div><label className="pn-label" htmlFor="asOf">As of</label><input id="asOf" name="asOf" type="date" defaultValue={asOfStr} className="pn-input" /></div>}
    >
      <table className="pn-table">
        <thead><tr><th>Account</th><th className="pn-num">Debit</th><th className="pn-num">Credit</th></tr></thead>
        <tbody>
          {tb.lines.map((l) => (
            <tr key={l.id}>
              <td><Link href={`/accounts/${l.id}`} className="hover:text-brand-text"><span className="font-mono text-[12px] text-muted">{l.code}</span> {l.name}</Link></td>
              <td className="pn-num">{l.tbDebit ? formatAmount(l.tbDebit, cur) : ""}</td>
              <td className="pn-num">{l.tbCredit ? formatAmount(l.tbCredit, cur) : ""}</td>
            </tr>
          ))}
          {tb.lines.length === 0 && <tr><td colSpan={3} className="text-muted">No balances yet.</td></tr>}
        </tbody>
        <tfoot>
          <tr>
            <td>Total {tb.balanced ? <span className="pn-badge pn-badge-success ml-2">Balanced</span> : <span className="pn-badge pn-badge-danger ml-2">Out of balance</span>}</td>
            <td className="pn-num">{formatAmount(tb.totalDebit, cur, { symbol: true })}</td>
            <td className="pn-num">{formatAmount(tb.totalCredit, cur, { symbol: true })}</td>
          </tr>
        </tfoot>
      </table>
    </ReportShell>
  );
}
