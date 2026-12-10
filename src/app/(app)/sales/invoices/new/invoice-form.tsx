"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { addDays, formatRate, lineAmount, parseQuantity, taxAmount } from "@/lib/documents/calc";
import { createInvoiceAction } from "../../actions";

type Customer = { id: string; displayName: string; terms: number | null };
type Item = { id: string; name: string; description: string | null; price: string; taxable: boolean };
type Income = { id: string; label: string };
type Rate = { id: string; name: string; rateBps: number };
type Project = { id: string; name: string; customerId: string | null };
type Line = { key: number; itemId: string; description: string; quantity: string; unitPrice: string; taxRateId: string };

let nextKey = 10;
const blank = (key: number, taxRateId = ""): Line => ({ key, itemId: "", description: "", quantity: "1", unitPrice: "", taxRateId });

function safe<T>(f: () => T): T | null {
  try {
    return f();
  } catch {
    return null;
  }
}

export function InvoiceForm({
  customers, items, income, rates, projects = [], currency, today, defaultTerms, customerId, projectId: initialProject,
}: {
  customers: Customer[]; items: Item[]; income: Income[]; rates: Rate[]; projects?: Project[]; currency: string; today: string; defaultTerms: number; customerId?: string; projectId?: string;
}) {
  const [state, action] = useActionState(createInvoiceAction, undefined);
  const [customer, setCustomer] = useState(customerId ?? "");
  const [date, setDate] = useState(today);
  const [dueTouched, setDueTouched] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [memo, setMemo] = useState("");
  const [projectId, setProjectId] = useState(initialProject ?? "");
  const customerProjects = projects.filter((p) => !p.customerId || p.customerId === customer);
  const project = customerProjects.some((p) => p.id === projectId) ? projectId : "";
  const defaultRate = rates[0]?.id ?? "";
  const [lines, setLines] = useState<Line[]>([blank(1), blank(2)]);

  const terms = customers.find((c) => c.id === customer)?.terms ?? defaultTerms;
  const autoDue = safe(() => addDays(new Date(date + "T00:00:00Z"), terms).toISOString().slice(0, 10)) ?? "";
  const due = dueTouched ? dueDate : autoDue;

  const calc = useMemo(() => {
    let subtotal = 0n, tax = 0n, bad = false;
    const per = lines.map((l) => {
      const q = safe(() => parseQuantity(l.quantity) ?? 1000n);
      const p = safe(() => parseAmount(l.unitPrice, currency) ?? 0n);
      if (q === null || p === null || p < 0n) { bad = true; return { amount: null, tax: 0n }; }
      const amount = lineAmount(q, p);
      const rate = rates.find((r) => r.id === l.taxRateId);
      const t = rate ? taxAmount(amount, rate.rateBps) : 0n;
      subtotal += amount;
      tax += t;
      return { amount, tax: t };
    });
    return { per, subtotal, tax, total: subtotal + tax, bad };
  }, [lines, rates, currency]);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickItem = (key: number, itemId: string) => {
    const it = items.find((i) => i.id === itemId);
    update(key, it ? { itemId, description: it.description || it.name, unitPrice: it.price, taxRateId: it.taxable ? defaultRate : "" } : { itemId });
  };
  const money = (m: bigint) => formatAmount(m, currency, { symbol: true });

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify({ customerId: customer, date, dueDate: due, memo, projectId: project, lines })} />
      <FormMessage state={state} />
      <section className="pn-card grid gap-5 p-6 md:grid-cols-[1fr_170px_170px]">
        <div>
          <label className="pn-label" htmlFor="customer">Customer</label>
          <select className="pn-input" id="customer" value={customer} onChange={(e) => setCustomer(e.target.value)} required>
            <option value="">Choose a customer…</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
          </select>
          {customers.length === 0 && <p className="pn-hint">No customers yet. <Link className="text-brand-text underline" href="/sales/customers/new">Add one first.</Link></p>}
        </div>
        <div>
          <label className="pn-label" htmlFor="date">Invoice date</label>
          <input className="pn-input" type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="dueDate">Due date</label>
          <input className="pn-input" type="date" id="dueDate" value={due} onChange={(e) => { setDueTouched(true); setDueDate(e.target.value); }} />
          <p className="pn-hint">{dueTouched ? "Set by you" : `Net ${terms} days`}</p>
        </div>
        {customerProjects.length > 0 && (
          <div>
            <label className="pn-label" htmlFor="project">Project <span className="font-normal text-muted">(optional)</span></label>
            <select className="pn-input" id="project" value={project} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {customerProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}
      </section>

      <section className="pn-card overflow-x-auto">
        <table className="pn-table min-w-[860px]">
          <thead>
            <tr>
              <th className="w-[210px]">Product or service</th>
              <th>Description</th>
              <th className="w-[90px] pn-num">Qty</th>
              <th className="w-[130px] pn-num">Rate</th>
              <th className="w-[170px]">Tax</th>
              <th className="w-[130px] pn-num">Amount</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.key}>
                <td className="py-2">
                  <select className="pn-input" aria-label={`Line ${i + 1} product`} value={l.itemId} onChange={(e) => pickItem(l.key, e.target.value)}>
                    <option value="">Choose…</option>
                    {items.length > 0 && <optgroup label="Products and services">{items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}</optgroup>}
                    <optgroup label="Or straight to an income account">{income.map((a) => <option key={a.id} value={"acct:" + a.id}>{a.label}</option>)}</optgroup>
                  </select>
                </td>
                <td className="py-2"><input className="pn-input" aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} /></td>
                <td className="py-2"><input className="pn-input text-right" aria-label={`Line ${i + 1} quantity`} inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} /></td>
                <td className="py-2"><input className="pn-input text-right" aria-label={`Line ${i + 1} rate`} inputMode="decimal" placeholder="0.00" value={l.unitPrice} onChange={(e) => update(l.key, { unitPrice: e.target.value })} /></td>
                <td className="py-2">
                  <select className="pn-input" aria-label={`Line ${i + 1} tax`} value={l.taxRateId} onChange={(e) => update(l.key, { taxRateId: e.target.value })}>
                    <option value="">No tax</option>
                    {rates.map((r) => <option key={r.id} value={r.id}>{r.name} ({formatRate(r.rateBps)})</option>)}
                  </select>
                </td>
                <td className="pn-num">{calc.per[i].amount === null ? <span className="text-danger">Check</span> : formatAmount(calc.per[i].amount!, currency)}</td>
                <td className="text-right">
                  {lines.length > 1 && (
                    <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>×</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-start justify-between gap-6 p-5">
          <button type="button" className="pn-btn pn-btn-secondary pn-btn-sm" onClick={() => setLines((ls) => [...ls, blank(nextKey++)])}>+ Add line</button>
          <dl className="grid min-w-[260px] grid-cols-[1fr_auto] gap-x-8 gap-y-1.5 text-right">
            <dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{money(calc.subtotal)}</dd>
            <dt className="text-muted">Sales tax</dt><dd className="tabular-nums">{money(calc.tax)}</dd>
            <dt className="border-t border-line pt-2 font-semibold">Total</dt><dd className="border-t border-line pt-2 text-[18px] font-semibold tabular-nums">{money(calc.total)}</dd>
          </dl>
        </div>
      </section>

      <section className="pn-card p-6">
        <label className="pn-label" htmlFor="memo">Message on invoice <span className="font-normal text-muted">(optional)</span></label>
        <textarea className="pn-input" id="memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Thank you for your business." />
      </section>

      <div className="flex items-center gap-4">
        <SubmitButton disabled={!customer || calc.bad || calc.total <= 0n} pendingText="Saving…">Save invoice</SubmitButton>
        <p className="text-[13px] text-muted">Saving posts it to your books: receivables up, income and sales tax recorded.</p>
      </div>
    </form>
  );
}
