"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { addDays, lineAmount, parseQuantity } from "@/lib/documents/calc";
import { FxField, TagFields, type Opt, type SavedRates, type Tags } from "./doc-extras";

export type SpendKind = "bill" | "expense" | "po" | "vendor-credit" | "recurring-bill";
type Vendor = { id: string; displayName: string; terms: number | null; currency?: string | null };
type Item = { id: string; label: string; stock: boolean; cost: string };
type Line = { key: number; target: string; description: string; quantity: string; amount: string; unitCost: string };
let nextKey = 10;
const blank = (key: number): Line => ({ key, target: "", description: "", quantity: "", amount: "", unitCost: "" });

const TEXT: Record<SpendKind, { date: string; ref: string; refHint: string; save: string; note: string }> = {
  bill: { date: "Bill date", ref: "Bill no.", refHint: "Vendor's invoice no.", save: "Save bill", note: "Saving records what you owe: expenses (or stock) up, accounts payable up." },
  expense: { date: "Payment date", ref: "Reference", refHint: "Receipt no.", save: "Save expense", note: "Saving records the spend and takes it out of the account it was paid from." },
  po: { date: "Order date", ref: "Expected", refHint: "", save: "Save purchase order", note: "A purchase order doesn't touch your books. Turn it into a bill when the goods and invoice arrive." },
  "vendor-credit": { date: "Credit date", ref: "Vendor's credit no.", refHint: "", save: "Save vendor credit", note: "Saving reduces what you owe this vendor. Apply it to their bills, or record a refund." },
  "recurring-bill": { date: "First bill on", ref: "Bill no.", refHint: "Optional", save: "Save recurring bill", note: "Paynora creates each bill on its date, and catches up if it missed any." },
};

/** Lines of spending for bills, expenses, purchase orders, vendor credits and recurring bills. */
export function SpendForm({
  kind, vendors, categories, items = [], payAccounts = [], projects = [], classes = [], locations = [], home, savedRates = {},
  today, defaultTerms, vendorId, projectId: initialProject, action,
}: {
  kind: SpendKind; vendors: Vendor[]; categories: Opt[]; items?: Item[]; payAccounts?: Opt[]; projects?: Opt[]; projectId?: string;
  classes?: Opt[]; locations?: Opt[]; home: string; savedRates?: SavedRates;
  today: string; defaultTerms: number; vendorId?: string; action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const t = TEXT[kind];
  const isExpense = kind === "expense", isPo = kind === "po", isCredit = kind === "vendor-credit", isRecurring = kind === "recurring-bill";
  const hasDue = kind === "bill";
  const pickable = isExpense ? vendors.filter((v) => !v.currency || v.currency === home) : vendors;
  const [party, setParty] = useState(vendorId && pickable.some((v) => v.id === vendorId) ? vendorId : "");
  const [date, setDate] = useState(today);
  const [dueTouched, setDueTouched] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [accountId, setAccountId] = useState(payAccounts[0]?.id ?? "");
  const [reference, setReference] = useState("");
  const [memo, setMemo] = useState("");
  const [shipTo, setShipTo] = useState("");
  const [projectId, setProjectId] = useState(initialProject ?? "");
  const [tags, setTags] = useState<Tags>({ classId: "", locationId: "" });
  const [fxRate, setFxRate] = useState("");
  const [schedule, setSchedule] = useState({ name: "", every: "1", unit: "MONTH", endDate: "", remaining: "" });
  const [lines, setLines] = useState<Line[]>([blank(1), blank(2)]);

  const vendor = vendors.find((v) => v.id === party);
  const currency = vendor?.currency ?? home;
  const foreign = currency !== home;
  const terms = vendor?.terms ?? defaultTerms;
  let autoDue = "";
  try { autoDue = addDays(new Date(date + "T00:00:00Z"), terms).toISOString().slice(0, 10); } catch { /* invalid date while typing */ }
  const due = dueTouched ? dueDate : autoDue;
  const itemsAllowed = !isCredit && !isRecurring;

  const calc = useMemo(() => {
    let total = 0n, bad = false;
    const per = lines.map((l) => {
      try {
        const isItem = l.target.startsWith("item:");
        if (isPo) {
          if (!l.target && !l.unitCost.trim()) return null;
          const q = parseQuantity(l.quantity) ?? 1000n;
          const c = parseAmount(l.unitCost, currency) ?? 0n;
          if (q <= 0n || c < 0n || !l.target) bad = true;
          const a = lineAmount(q, c);
          total += a;
          return a;
        }
        const v = parseAmount(l.amount, currency) ?? 0n;
        if (v < 0n || (v > 0n && !l.target)) bad = true;
        if (isItem && items.find((i) => `item:${i.id}` === l.target)?.stock && !(parseQuantity(l.quantity) ?? 0n)) bad = true;
        total += v;
        return v;
      } catch { bad = true; return null; }
    });
    return { total, bad, per };
  }, [lines, currency, isPo, items]);
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pick = (l: Line, target: string) => {
    const it = items.find((i) => `item:${i.id}` === target);
    update(l.key, it ? { target, description: l.description || it.label, quantity: l.quantity || "1", unitCost: !foreign && it.cost ? it.cost : l.unitCost } : { target });
  };
  const needsVendor = !isExpense;
  const ready = (!needsVendor || !!party) && (!isExpense || !!accountId) && !calc.bad && calc.total > 0n && (!isRecurring || !!schedule.name.trim());
  const payload = {
    partyId: party, date, dueDate: hasDue ? due : "", accountId, reference, memo, shipTo, projectId, ...tags, fxRate: foreign ? fxRate : "", ...schedule,
    lines: lines.map(({ key: _k, ...l }) => (isPo ? { ...l, amount: "" } : l)),
  };

  return (
    <form action={formAction} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <FormMessage state={state} />
      {isRecurring && (
        <section className="pn-card grid gap-5 p-6 md:grid-cols-[1fr_120px_150px_170px_150px]">
          <div>
            <label className="pn-label" htmlFor="name">Template name</label>
            <input className="pn-input" id="name" value={schedule.name} onChange={(e) => setSchedule({ ...schedule, name: e.target.value })} placeholder="Office rent" required />
          </div>
          <div><label className="pn-label" htmlFor="every">Every</label><input className="pn-input text-right" id="every" inputMode="numeric" value={schedule.every} onChange={(e) => setSchedule({ ...schedule, every: e.target.value })} /></div>
          <div>
            <label className="pn-label" htmlFor="unit">Period</label>
            <select className="pn-input" id="unit" value={schedule.unit} onChange={(e) => setSchedule({ ...schedule, unit: e.target.value })}>
              <option value="WEEK">Week(s)</option><option value="MONTH">Month(s)</option><option value="YEAR">Year(s)</option>
            </select>
          </div>
          <div><label className="pn-label" htmlFor="endDate">End date <span className="font-normal text-muted">(optional)</span></label><input className="pn-input" type="date" id="endDate" value={schedule.endDate} onChange={(e) => setSchedule({ ...schedule, endDate: e.target.value })} /></div>
          <div><label className="pn-label" htmlFor="remaining">Or stop after</label><input className="pn-input text-right" id="remaining" inputMode="numeric" placeholder="No limit" value={schedule.remaining} onChange={(e) => setSchedule({ ...schedule, remaining: e.target.value })} /></div>
        </section>
      )}
      <section className="pn-card grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-4">
        <div className="xl:col-span-2">
          <label className="pn-label" htmlFor="party">Vendor {!needsVendor && <span className="font-normal text-muted">(optional)</span>}</label>
          <select className="pn-input" id="party" value={party} onChange={(e) => setParty(e.target.value)} required={needsVendor}>
            <option value="">{needsVendor ? "Choose a vendor…" : "No vendor"}</option>
            {pickable.map((v) => <option key={v.id} value={v.id}>{v.displayName}{v.currency && v.currency !== home ? ` (${v.currency})` : ""}</option>)}
          </select>
          {needsVendor && vendors.length === 0 && <p className="pn-hint">No vendors yet. <Link className="text-brand-text underline" href="/expenses/vendors/new">Add one first.</Link></p>}
          {foreign && <p className="pn-hint">This vendor bills you in {currency}. Amounts below are in {currency}.</p>}
          {isExpense && pickable.length < vendors.length && <p className="pn-hint">Vendors in another currency aren&apos;t listed: expenses are paid from your {home} accounts. Use a bill instead.</p>}
        </div>
        {isExpense && (
          <div className="xl:col-span-2">
            <label className="pn-label" htmlFor="account">Paid from</label>
            <select className="pn-input" id="account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {payAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="pn-label" htmlFor="date">{t.date}</label>
          <input className="pn-input" type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        {hasDue && (
          <div>
            <label className="pn-label" htmlFor="dueDate">Due date</label>
            <input className="pn-input" type="date" id="dueDate" value={due} onChange={(e) => { setDueTouched(true); setDueDate(e.target.value); }} />
            <p className="pn-hint">{dueTouched ? "Set by you" : `Net ${terms} days`}</p>
          </div>
        )}
        {isPo ? (
          <div>
            <label className="pn-label" htmlFor="reference">Expected by <span className="font-normal text-muted">(optional)</span></label>
            <input className="pn-input" type="date" id="reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        ) : (
          <div>
            <label className="pn-label" htmlFor="reference">{t.ref} <span className="font-normal text-muted">(optional)</span></label>
            <input className="pn-input" id="reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t.refHint} />
          </div>
        )}
        {foreign && (kind === "bill" || isCredit) && <FxField currency={currency} home={home} saved={savedRates} value={fxRate} onChange={setFxRate} />}
        {(kind === "bill" || isExpense) && projects.length > 0 && (
          <div>
            <label className="pn-label" htmlFor="project">Project <span className="font-normal text-muted">(optional)</span></label>
            <select className="pn-input" id="project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
        )}
        {(kind === "bill" || isExpense || isRecurring) && <TagFields classes={classes} locations={locations} value={tags} onChange={setTags} />}
      </section>

      <section className="pn-card overflow-x-auto">
        <table className="pn-table min-w-[820px]">
          <thead>
            <tr>
              <th className="w-[300px]">{itemsAllowed ? "Category or product" : "Category"}</th>
              <th>Description</th>
              {itemsAllowed && <th className="w-[100px] pn-num">Qty</th>}
              {isPo && <th className="w-[130px] pn-num">Unit cost</th>}
              <th className="w-[150px] pn-num">Amount</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const it = items.find((x) => `item:${x.id}` === l.target);
              return (
                <tr key={l.key}>
                  <td className="py-2">
                    <select className="pn-input" aria-label={`Line ${i + 1} category`} value={l.target} onChange={(e) => pick(l, e.target.value)}>
                      <option value="">Choose…</option>
                      <optgroup label="Categories">{categories.map((c) => <option key={c.id} value={"acct:" + c.id}>{c.label}</option>)}</optgroup>
                      {itemsAllowed && items.length > 0 && <optgroup label="Products">{items.map((x) => <option key={x.id} value={"item:" + x.id}>{x.label}{x.stock ? " (stock)" : ""}</option>)}</optgroup>}
                    </select>
                  </td>
                  <td className="py-2"><input className="pn-input" aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} /></td>
                  {itemsAllowed && (
                    <td className="py-2">
                      {(isPo || it) && <input className="pn-input text-right" aria-label={`Line ${i + 1} quantity`} inputMode="decimal" placeholder={isPo ? "1" : ""} value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} />}
                    </td>
                  )}
                  {isPo && <td className="py-2"><input className="pn-input text-right" aria-label={`Line ${i + 1} unit cost`} inputMode="decimal" placeholder="0.00" value={l.unitCost} onChange={(e) => update(l.key, { unitCost: e.target.value })} /></td>}
                  <td className="py-2">
                    {isPo
                      ? <p className="pn-num pr-2">{calc.per[i] == null ? "" : formatAmount(calc.per[i]!, currency)}</p>
                      : <input className="pn-input text-right" inputMode="decimal" placeholder="0.00" aria-label={`Line ${i + 1} amount`} value={l.amount} onChange={(e) => update(l.key, { amount: e.target.value })} />}
                  </td>
                  <td className="text-right">
                    {lines.length > 1 && <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>×</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-6 p-5">
          <button type="button" className="pn-btn pn-btn-secondary pn-btn-sm" onClick={() => setLines((ls) => [...ls, blank(nextKey++)])}>+ Add line</button>
          <p className="text-[16px]"><span className="mr-6 text-muted">Total{foreign ? ` (${currency})` : ""}</span><span className="text-[20px] font-semibold tabular-nums">{formatAmount(calc.total, currency, { symbol: true })}</span></p>
        </div>
        {itemsAllowed && !isPo && items.some((x) => x.stock) && <p className="px-5 pb-4 text-[13px] text-muted">For a stock-tracked product, enter the quantity and the total you paid: it goes into stock at that cost.</p>}
      </section>

      {isPo && (
        <section className="pn-card p-6">
          <label className="pn-label" htmlFor="shipTo">Ship to <span className="font-normal text-muted">(optional)</span></label>
          <textarea className="pn-input" id="shipTo" rows={2} value={shipTo} onChange={(e) => setShipTo(e.target.value)} />
        </section>
      )}
      <section className="pn-card p-6">
        <label className="pn-label" htmlFor="memo">Memo <span className="font-normal text-muted">(optional)</span></label>
        <textarea className="pn-input" id="memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton disabled={!ready} pendingText="Saving…">{t.save}</SubmitButton>
        <p className="text-[13px] text-muted">{t.note}</p>
      </div>
    </form>
  );
}
