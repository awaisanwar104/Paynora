import { Money } from "@/components/page-header";
import { formatQuantity } from "@/lib/documents/calc";

/** The category lines of a bill or expense. */
export function SpendLines({ lines, total, currency }: { lines: { id: string; description: string | null; amount: bigint; account: { code: string; name: string }; item?: { name: string } | null; quantity?: bigint | null }[]; total: bigint; currency: string }) {
  return (
    <section className="pn-card overflow-hidden">
      <table className="pn-table">
        <thead><tr><th>Category</th><th>Description</th><th className="pn-num">Amount</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}><td>{l.item ? <><span className="font-medium">{l.item.name}</span>{l.quantity ? <span className="text-muted"> × {formatQuantity(l.quantity)}</span> : null}<span className="block text-[13px] text-muted">{l.account.code} {l.account.name}</span></> : <>{l.account.code} {l.account.name}</>}</td><td className="text-muted">{l.description}</td><td className="pn-num"><Money minor={l.amount} currency={currency} /></td></tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={2} className="font-semibold">Total</td><td className="pn-num font-semibold"><Money minor={total} currency={currency} /></td></tr></tfoot>
      </table>
    </section>
  );
}
