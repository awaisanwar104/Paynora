import Link from "next/link";
import { formatDate } from "@/lib/dates";
import { Money } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";

/** Summary card plus applied documents, for received payments and bill payments. */
export function PaymentDetail({
  rows, applied, currency, journalEntryId, created, voided,
}: {
  rows: [string, React.ReactNode][]; applied: { id: string; href: string; label: string; amount: bigint }[];
  currency: string; journalEntryId: string; created?: boolean; voided?: boolean;
}) {
  return (
    <>
      {created && <p className="pn-alert pn-alert-success mb-6" role="status">Saved and posted to your books.</p>}
      {voided && <p className="pn-alert pn-alert-success mb-6" role="status">Voided. A reversing entry was posted and the amounts are open again.</p>}
      <section className="pn-card p-6">
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[180px_1fr]">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <Link href={`/journal/${journalEntryId}`} className="mt-4 inline-block text-[13px] text-brand-text underline">View journal entry</Link>
      </section>
      <section className="pn-card mt-6 overflow-hidden">
        <h2 className="px-5 pt-4 text-[16px]">Applied to</h2>
        <table className="pn-table mt-3">
          <thead><tr><th>Document</th><th className="pn-num">Amount</th></tr></thead>
          <tbody>
            {applied.map((a) => (
              <tr key={a.id}><td><Link className="font-medium text-brand-text hover:underline" href={a.href}>{a.label}</Link></td><td className="pn-num"><Money minor={a.amount} currency={currency} /></td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

export const statusCell = (s: string) => <PostedBadge status={s} />;
export const dateCell = (d: Date) => formatDate(d);
