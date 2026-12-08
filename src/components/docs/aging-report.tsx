import Link from "next/link";
import { AGING_BUCKETS, agingBucket } from "@/lib/documents/calc";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money } from "@/components/page-header";

type Row = { dueDate: Date; total: bigint; amountPaid: bigint; party: { id: string; displayName: string } };

/** Unpaid amounts by contact and by how far past due they are. */
export function AgingReport({ rows, currency, asOf, partyHref, empty }: { rows: Row[]; currency: string; asOf: Date; partyHref: (id: string) => string; empty: string }) {
  const byParty = new Map<string, { name: string; cells: bigint[] }>();
  const totals = AGING_BUCKETS.map(() => 0n);
  for (const r of rows) {
    const p = byParty.get(r.party.id) ?? { name: r.party.displayName, cells: AGING_BUCKETS.map(() => 0n) };
    const b = agingBucket(r.dueDate, asOf);
    const open = r.total - r.amountPaid;
    p.cells[b] += open;
    totals[b] += open;
    byParty.set(r.party.id, p);
  }
  const list = [...byParty.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  const sum = (c: bigint[]) => c.reduce((s, v) => s + v, 0n);
  if (list.length === 0) return <EmptyState title="Nothing outstanding">{empty}</EmptyState>;
  return (
    <div className="pn-card overflow-x-auto">
      <p className="px-5 pt-4 text-[13px] text-muted">As of {formatDate(asOf)}</p>
      <table className="pn-table mt-2 min-w-[760px]">
        <thead><tr><th>Name</th>{AGING_BUCKETS.map((b) => <th key={b} className="pn-num">{b}</th>)}<th className="pn-num">Total</th></tr></thead>
        <tbody>
          {list.map(([id, p]) => (
            <tr key={id}>
              <td><Link className="font-medium text-brand-text hover:underline" href={partyHref(id)}>{p.name}</Link></td>
              {p.cells.map((c, i) => <td key={i} className={`pn-num ${i >= 2 && c > 0n ? "text-danger" : ""}`}>{c === 0n ? <span className="text-muted">—</span> : <Money minor={c} currency={currency} />}</td>)}
              <td className="pn-num font-semibold"><Money minor={sum(p.cells)} currency={currency} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold"><td>Total</td>{totals.map((t, i) => <td key={i} className="pn-num"><Money minor={t} currency={currency} /></td>)}<td className="pn-num"><Money minor={sum(totals)} currency={currency} /></td></tr>
        </tfoot>
      </table>
    </div>
  );
}
