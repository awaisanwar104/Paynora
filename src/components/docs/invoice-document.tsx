import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatQuantity, formatRate } from "@/lib/documents/calc";

export type InvoiceDoc = {
  number: string; date: Date; dueDate?: Date | null; memo: string | null; status: string;
  subtotal: bigint; taxTotal: bigint; total: bigint; amountPaid?: bigint;
  customer: { displayName: string; companyName: string | null; email: string | null; billingAddress: string | null } | null;
  lines: { id: string; description: string; quantity: { toString(): string }; unitPrice: bigint; amount: bigint; taxRate: { rateBps: number } | null; item: { name: string } | null }[];
};

const qty = (q: { toString(): string }) => (typeof q === "bigint" ? formatQuantity(q) : formatQuantity(BigInt(Math.round(Number(q.toString()) * 1000))));

/** How a document of another kind (estimate, receipt, credit note) differs from an invoice. */
export type DocLook = { title: string; party?: string; facts?: [string, string][]; balance?: boolean; total?: string };

/** A sales document as the customer sees it. Used on the detail pages and the print view. */
export function InvoiceDocument({ inv, company, currency, look }: { inv: InvoiceDoc; company: { name: string }; currency: string; look?: DocLook }) {
  const m = (v: bigint) => formatAmount(v, currency, { symbol: true });
  const paid = inv.amountPaid ?? 0n;
  const due = inv.total - paid;
  const l = { title: "Invoice", party: "Bill to", balance: true, total: "Total", ...look };
  const facts: [string, string][] = l.facts ?? [["Invoice date", formatDate(inv.date)], ...(inv.dueDate ? [["Due date", formatDate(inv.dueDate)] as [string, string]] : [])];
  return (
    <article className="relative bg-surface p-10 text-[14px] leading-[22px]">
      {inv.status === "VOID" && <div className="pointer-events-none absolute right-10 top-10 rotate-[-8deg] rounded border-2 border-danger px-3 py-1 text-[22px] font-bold tracking-widest text-danger">VOID</div>}
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="text-[22px] font-semibold leading-[30px]">{company.name}</p>
        </div>
        <div className="text-right">
          <p className="text-[28px] font-semibold uppercase leading-[34px] tracking-wide text-brand-text">{l.title}</p>
          <p className="font-medium">{inv.number}</p>
        </div>
      </header>
      <section className="mt-8 grid gap-6 sm:grid-cols-[1fr_auto]">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">{l.party}</p>
          <p className="font-medium">{inv.customer?.displayName ?? "Cash sale"}</p>
          {inv.customer?.companyName && <p>{inv.customer.companyName}</p>}
          {inv.customer?.billingAddress && <p className="whitespace-pre-line">{inv.customer.billingAddress}</p>}
          {inv.customer?.email && <p className="text-muted">{inv.customer.email}</p>}
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1 self-start text-right">
          {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}
          {l.balance && <><dt className="text-muted">Balance due</dt><dd className="font-semibold">{m(inv.status === "VOID" ? 0n : due)}</dd></>}
        </dl>
      </section>
      <table className="mt-8 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-ink text-left text-[12px] uppercase tracking-wide text-muted">
            <th className="py-2 pr-3 font-semibold">Description</th>
            <th className="py-2 pr-3 text-right font-semibold">Qty</th>
            <th className="py-2 pr-3 text-right font-semibold">Rate</th>
            <th className="py-2 pr-3 text-right font-semibold">Tax</th>
            <th className="py-2 text-right font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l) => (
            <tr key={l.id} className="border-b border-line align-top">
              <td className="py-2.5 pr-3">
                {l.item && <span className="font-medium">{l.item.name}</span>}
                {l.description && l.description !== l.item?.name && <span className={l.item ? "block text-muted" : ""}>{l.description}</span>}
              </td>
              <td className="py-2.5 pr-3 text-right tabular-nums">{qty(l.quantity)}</td>
              <td className="py-2.5 pr-3 text-right tabular-nums">{formatAmount(l.unitPrice, currency)}</td>
              <td className="py-2.5 pr-3 text-right text-muted">{l.taxRate ? formatRate(l.taxRate.rateBps) : "—"}</td>
              <td className="py-2.5 text-right tabular-nums">{formatAmount(l.amount, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-6 flex flex-wrap justify-between gap-6">
        <p className="max-w-[420px] whitespace-pre-line text-muted">{inv.memo}</p>
        <dl className="grid min-w-[260px] grid-cols-[1fr_auto] gap-x-8 gap-y-1.5 text-right">
          <dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{m(inv.subtotal)}</dd>
          <dt className="text-muted">Sales tax</dt><dd className="tabular-nums">{m(inv.taxTotal)}</dd>
          <dt className={l.balance ? "font-semibold" : "border-t border-line pt-2 text-[16px] font-semibold"}>{l.total}</dt>
          <dd className={l.balance ? "font-semibold tabular-nums" : "border-t border-line pt-2 text-[18px] font-semibold tabular-nums"}>{m(inv.total)}</dd>
          {l.balance && paid > 0n && <><dt className="text-muted">Paid and credited</dt><dd className="tabular-nums">−{m(paid)}</dd></>}
          {l.balance && <>
            <dt className="border-t border-line pt-2 text-[16px] font-semibold">Balance due</dt>
            <dd className="border-t border-line pt-2 text-[18px] font-semibold tabular-nums">{m(inv.status === "VOID" ? 0n : due)}</dd>
          </>}
        </dl>
      </div>
    </article>
  );
}

export const invoiceInclude = {
  customer: { select: { displayName: true, companyName: true, email: true, billingAddress: true } },
  lines: { orderBy: { position: "asc" as const }, include: { item: { select: { name: true } }, taxRate: { select: { rateBps: true, name: true } }, account: { select: { name: true, code: true } } } },
};
