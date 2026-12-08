import { Money } from "@/components/page-header";

/** The category lines of a bill or expense. */
export function SpendLines({ lines, total, currency }: { lines: { id: string; description: string | null; amount: bigint; account: { code: string; name: string } }[]; total: bigint; currency: string }) {
  return (
    <section className="pn-card overflow-hidden">
      <table className="pn-table">
        <thead><tr><th>Category</th><th>Description</th><th className="pn-num">Amount</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}><td>{l.account.code} {l.account.name}</td><td className="text-muted">{l.description}</td><td className="pn-num"><Money minor={l.amount} currency={currency} /></td></tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={2} className="font-semibold">Total</td><td className="pn-num font-semibold"><Money minor={total} currency={currency} /></td></tr></tfoot>
      </table>
    </section>
  );
}
