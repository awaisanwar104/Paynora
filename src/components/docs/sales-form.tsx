"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { addDays, formatRate, lineAmount, parseQuantity, taxAmount } from "@/lib/documents/calc";
import { FxField, TagFields, type Opt, type SavedRates, type Tags } from "./doc-extras";

export type SalesKind = "invoice" | "estimate" | "receipt" | "credit" | "recurring";
type Customer = { id: string; displayName: string; terms: number | null; currency: string | null };
type Item = { id: string; name: string; description: string | null; price: string; taxable: boolean; stock?: string };
type Rate = { id: string; name: string; rateBps: number };
type Project = { id: string; name: string; customerId: string | null };
type Line = { key: number; itemId: string; description: string; quantity: string; unitPrice: string; taxRateId: string };
export type SalesLineValue = Omit<Line, "key">;

let nextKey = 100;
const blank = (key: number): Line => ({ key, itemId: "", description: "", quantity: "1", unitPrice: "", taxRateId: "" });

function safe<T>(f: () => T): T | null {
  try { return f(); } catch { return null; }
}

const TEXT: Record<SalesKind, { date: string; save: string; note: string; memo: string; placeholder: string }> = {
  invoice: { date: "Invoice date", save: "Save invoice", note: "Saving posts it to your books: receivables up, income and sales tax recorded.", memo: "Message on invoice", placeholder: "Thank you for your business." },
  estimate: { date: "Estimate date", save: "Save estimate", note: "Estimates don't touch your books. Turn one into an invoice when the customer accepts.", memo: "Message on estimate", placeholder: "Valid for 30 days." },
  receipt: { date: "Sale date", save: "Save sales receipt", note: "For sales paid on the spot: the money goes straight into the account you choose.", memo: "Message on receipt", placeholder: "Thank you!" },
  credit: { date: "Credit date", save: "Save credit note", note: "Saving reduces what the customer owes you. Apply it to invoices or refund it afterwards.", memo: "Reason for the credit", placeholder: "Returned goods" },
  recurring: { date: "First invoice on", save: "Save recurring invoice", note: "Paynora creates each invoice on its date, and catches up if it missed any.", memo: "Message on each invoice", placeholder: "Monthly retainer" },
};

export function SalesForm({
  kind, action, customers, items, income, rates, projects = [], classes = [], locations = [], depositAccounts = [], home, savedRates = {},
  today, defaultTerms, customerId, projectId: initialProject, initialLines, nextNumber,
}: {
  kind: SalesKind; action: (s: FormState, f: FormData) => Promise<FormState>;
  customers: Customer[]; items: Item[]; income: Opt[]; rates: Rate[]; projects?: Project[]; classes?: Opt[]; locations?: Opt[]; depositAccounts?: Opt[];
  home: string; savedRates?: SavedRates; today: string; defaultTerms: number; customerId?: string; projectId?: string; initialLines?: SalesLineValue[]; nextNumber?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const t = TEXT[kind];
  const pickable = kind === "receipt" ? customers.filter((c) => !c.currency || c.currency === home) : customers;
  const [customer, setCustomer] = useState(customerId && pickable.some((c) => c.id === customerId) ? customerId : "");
  const [date, setDate] = useState(today);
  const [dueTouched, setDueTouched] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [memo, setMemo] = useState("");
  const [projectId, setProjectId] = useState(initialProject ?? "");
  const [tags, setTags] = useState<Tags>({ classId: "", locationId: "" });
  const [fxRate, setFxRate] = useState("");
  const [deposit, setDeposit] = useState(depositAccounts[0]?.id ?? "");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [schedule, setSchedule] = useState({ name: "", every: "1", unit: "MONTH", endDate: "", remaining: "" });
  const [lines, setLines] = useState<Line[]>(initialLines?.length ? initialLines.map((l, i) => ({ ...l, key: i + 1 })) : [blank(1), blank(2)]);

  const cust = customers.find((c) => c.id === customer);
  const currency = cust?.currency ?? home;
  const foreign = currency !== home;
  const terms = cust?.terms ?? defaultTerms;
  const autoDue = safe(() => addDays(new Date(date + "T00:00:00Z"), terms).toISOString().slice(0, 10)) ?? "";
  const due = dueTouched ? dueDate : autoDue;
  const customerProjects = projects.filter((p) => !p.customerId || p.customerId === customer);
  const project = customerProjects.some((p) => p.id === projectId) ? projectId : "";

  const calc = useMemo(() => {
    let subtotal = 0n, tax = 0n, bad = false;
    const per = lines.map((l) => {
      const q = safe(() => parseQuantity(l.quantity) ?? 1000n);
      const p = safe(() => parseAmount(l.unitPrice, currency) ?? 0n);
      if (q === null || p === null || p < 0n || q <= 0n) { bad = true; return { amount: null as bigint | null }; }
      const amount = lineAmount(q, p);
      const rate = rates.find((r) => r.id === l.taxRateId);
      subtotal += amount;
      tax += rate ? taxAmount(amount, rate.rateBps) : 0n;
      return { amount };
    });
    return { per, subtotal, tax, total: subtotal + tax, bad };
  }, [lines, rates, currency]);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickItem = (key: number, itemId: string) => {
    const it = items.find((i) => i.id === itemId);
    update(key, it ? { itemId, description: it.description || it.name, unitPrice: foreign ? "" : it.price, taxRateId: it.taxable ? rates[0]?.id ?? "" : "" } : { itemId });
  };
  const money = (m: bigint) => formatAmount(m, currency, { symbol: true });
  const payload = {
    customerId: customer, date, dueDate: due, expiryDate, memo, projectId: project, ...tags, fxRate: foreign ? fxRate : "",
    depositAccountId: deposit, method, reference, ...schedule, lines: lines.map(({ key: _k, ...l }) => l),
  };
  const needsCustomer = kind !== "receipt";
  const ready = (!needsCustomer || !!customer) && !calc.bad && calc.total > 0n && (kind !== "receipt" || !!deposit) && (kind !== "recurring" || !!schedule.name.trim());

  return (
    <form action={formAction} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <FormMessage state={state} />
      {kind === "recurring" && (
        <section className="pn-card grid gap-5 p-6 md:grid-cols-[1fr_120px_150px_170px_150px]">
          <div>
            <label className="pn-label" htmlFor="name">Template name</label>
            <input className="pn-input" id="name" value={schedule.name} onChange={(e) => setSchedule({ ...schedule, name: e.target.value })} placeholder="Monthly retainer: Acme" required />
          </div>
          <div>
            <label className="pn-label" htmlFor="every">Every</label>
            <input className="pn-input text-right" id="every" inputMode="numeric" value={schedule.every} onChange={(e) => setSchedule({ ...schedule, every: e.target.value })} />
          </div>
          <div>
            <label className="pn-label" htmlFor="unit">Period</label>
            <select className="pn-input" id="unit" value={schedule.unit} onChange={(e) => setSchedule({ ...schedule, unit: e.target.value })}>
              <option value="WEEK">Week(s)</option><option value="MONTH">Month(s)</option><option value="YEAR">Year(s)</option>
            </select>
          </div>
          <div>
            <label className="pn-label" htmlFor="endDate">End date <span className="font-normal text-muted">(optional)</span></label>
            <input className="pn-input" type="date" id="endDate" value={schedule.endDate} onChange={(e) => setSchedule({ ...schedule, endDate: e.target.value })} />
          </div>
          <div>
            <label className="pn-label" htmlFor="remaining">Or stop after</label>
            <input className="pn-input text-right" id="remaining" inputMode="numeric" placeholder="No limit" value={schedule.remaining} onChange={(e) => setSchedule({ ...schedule, remaining: e.target.value })} />
          </div>
        </section>
      )}
      <section className="pn-card grid gap-5 p-6 md:grid-cols-[1fr_170px_170px]">
        <div>
          <label className="pn-label" htmlFor="customer">Customer {!needsCustomer && <span className="font-normal text-muted">(optional)</span>}</label>
          <select className="pn-input" id="customer" value={customer} onChange={(e) => setCustomer(e.target.value)} required={needsCustomer}>
            <option value="">{needsCustomer ? "Choose a customer…" : "No customer"}</option>
            {pickable.map((c) => <option key={c.id} value={c.id}>{c.displayName}{c.currency && c.currency !== home ? ` (${c.currency})` : ""}</option>)}
          </select>
          {needsCustomer && customers.length === 0 && <p className="pn-hint">No customers yet. <Link className="text-brand-text underline" href="/sales/customers/new">Add one first.</Link></p>}
          {kind === "receipt" && pickable.length < customers.length && <p className="pn-hint">Customers billed in another currency aren&apos;t listed: sales receipts are in {home}.</p>}
          {foreign && <p className="pn-hint">This customer is billed in {currency}. Amounts below are in {currency}.</p>}
        </div>
        {(
          <div>
            <label className="pn-label" htmlFor="date">{t.date}</label>
            <input className="pn-input" type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
        )}
        {kind === "invoice" && (
          <div>
            <label className="pn-label" htmlFor="dueDate">Due date</label>
            <input className="pn-input" type="date" id="dueDate" value={due} onChange={(e) => { setDueTouched(true); setDueDate(e.target.value); }} />
            <p className="pn-hint">{dueTouched ? "Set by you" : `Net ${terms} days`}</p>
          </div>
        )}
        {kind === "recurring" && (
          <div>
            <label className="pn-label">Payment terms</label>
            <p className="pt-2 text-muted">Net {terms} days from each invoice</p>
          </div>
        )}
        {kind === "estimate" && (
          <div>
            <label className="pn-label" htmlFor="expiryDate">Expires <span className="font-normal text-muted">(optional)</span></label>
            <input className="pn-input" type="date" id="expiryDate" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </div>
        )}
        {kind === "receipt" && (
          <>
            <div>
              <label className="pn-label" htmlFor="deposit">Deposit to</label>
              <select className="pn-input" id="deposit" value={deposit} onChange={(e) => setDeposit(e.target.value)}>
                {depositAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </div>
            <div>
              <label className="pn-label" htmlFor="method">Paid by <span className="font-normal text-muted">(optional)</span></label>
              <input className="pn-input" id="method" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="Card, cash…" />
            </div>
            <div>
              <label className="pn-label" htmlFor="reference">Reference <span className="font-normal text-muted">(optional)</span></label>
              <input className="pn-input" id="reference" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          </>
        )}
        {foreign && (kind === "invoice" || kind === "credit") && <FxField currency={currency} home={home} saved={savedRates} value={fxRate} onChange={setFxRate} />}
        {kind === "invoice" && customerProjects.length > 0 && (
          <div>
            <label className="pn-label" htmlFor="project">Project <span className="font-normal text-muted">(optional)</span></label>
            <select className="pn-input" id="project" value={project} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {customerProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}
        {(kind === "invoice" || kind === "receipt" || kind === "recurring") && <TagFields classes={classes} locations={locations} value={tags} onChange={setTags} />}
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
            {lines.map((l, i) => {
              const stock = items.find((it) => it.id === l.itemId)?.stock;
              return (
                <tr key={l.key}>
                  <td className="py-2">
                    <select className="pn-input" aria-label={`Line ${i + 1} product`} value={l.itemId} onChange={(e) => pickItem(l.key, e.target.value)}>
                      <option value="">Choose…</option>
                      {items.length > 0 && <optgroup label="Products and services">{items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}</optgroup>}
                      <optgroup label="Or straight to an income account">{income.map((a) => <option key={a.id} value={"acct:" + a.id}>{a.label}</option>)}</optgroup>
                    </select>
                    {stock && <p className="pn-hint">{stock} in stock</p>}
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
                    {lines.length > 1 && <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>×</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap items-start justify-between gap-6 p-5">
          <button type="button" className="pn-btn pn-btn-secondary pn-btn-sm" onClick={() => setLines((ls) => [...ls, blank(nextKey++)])}>+ Add line</button>
          <dl className="grid min-w-[260px] grid-cols-[1fr_auto] gap-x-8 gap-y-1.5 text-right">
            <dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{money(calc.subtotal)}</dd>
            <dt className="text-muted">Sales tax</dt><dd className="tabular-nums">{money(calc.tax)}</dd>
            <dt className="border-t border-line pt-2 font-semibold">Total{foreign ? ` (${currency})` : ""}</dt><dd className="border-t border-line pt-2 text-[18px] font-semibold tabular-nums">{money(calc.total)}</dd>
          </dl>
        </div>
      </section>

      <section className="pn-card p-6">
        <label className="pn-label" htmlFor="memo">{t.memo} <span className="font-normal text-muted">(optional)</span></label>
        <textarea className="pn-input" id="memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t.placeholder} />
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton disabled={!ready} pendingText="Saving…">{t.save}</SubmitButton>
        <p className="text-[13px] text-muted">{nextNumber ? `Number ${nextNumber}. ` : ""}{t.note}</p>
      </div>
    </form>
  );
}
