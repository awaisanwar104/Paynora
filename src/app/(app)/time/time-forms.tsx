"use client";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { formatAmount } from "@/lib/money";
import { billTimeAction, deleteTimeAction, logTimeAction } from "./actions";

type Opt = { id: string; label: string };
type Project = { id: string; label: string; customerId: string | null; rate: string };
type Item = { id: string; label: string; price: string };

export function TimeForm({ today, people, customers, projects, items, projectId }: { today: string; people: Opt[]; customers: Opt[]; projects: Project[]; items: Item[]; projectId?: string }) {
  const [state, action] = useActionState(logTimeAction, undefined);
  const [project, setProject] = useState(projectId ?? "");
  const [customer, setCustomer] = useState(projects.find((p) => p.id === projectId)?.customerId ?? "");
  const [billable, setBillable] = useState(!!projects.find((p) => p.id === projectId)?.customerId);
  const [item, setItem] = useState("");
  const [rate, setRate] = useState(projects.find((p) => p.id === projectId)?.rate ?? "");
  const v = (k: string, d = "") => state?.values?.[k] ?? d;
  const pickProject = (id: string) => {
    setProject(id);
    const p = projects.find((x) => x.id === id);
    if (p?.customerId) { setCustomer(p.customerId); setBillable(true); }
    if (p?.rate) setRate(p.rate);
  };
  return (
    <form action={action} className="pn-card grid gap-4 p-5 md:grid-cols-6 md:items-end">
      <div className="md:col-span-6"><FormMessage state={state} /></div>
      <div>
        <label className="pn-label" htmlFor="date">Date</label>
        <input className="pn-input" type="date" id="date" name="date" required defaultValue={v("date", today)} />
      </div>
      <div>
        <label className="pn-label" htmlFor="duration">Hours</label>
        <input className="pn-input" id="duration" name="duration" required defaultValue={v("duration")} placeholder="1:30 or 1.5" />
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="who">Who</label>
        <select className="pn-input" id="who" name="who" defaultValue={v("who", "me")}>
          {people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="projectId">Project</label>
        <select className="pn-input" id="projectId" name="projectId" value={project} onChange={(e) => pickProject(e.target.value)}>
          <option value="">No project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="customerId">Customer</label>
        <select className="pn-input" id="customerId" name="customerId" value={customer} onChange={(e) => setCustomer(e.target.value)} disabled={!!projects.find((p) => p.id === project)?.customerId}>
          <option value="">No customer</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        {!!projects.find((p) => p.id === project)?.customerId && <input type="hidden" name="customerId" value={customer} />}
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="itemId">Service <span className="font-normal text-muted">(optional)</span></label>
        <select className="pn-input" id="itemId" name="itemId" value={item} onChange={(e) => { setItem(e.target.value); const it = items.find((i) => i.id === e.target.value); if (it?.price && !rate) setRate(it.price); }}>
          <option value="">None</option>
          {items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="description">Notes</label>
        <input className="pn-input" id="description" name="description" maxLength={300} defaultValue={v("description")} placeholder="What was done" />
      </div>
      <div className="flex items-center gap-4 md:col-span-2 md:pb-2">
        <label className="flex items-center gap-2"><input type="checkbox" name="billable" value="1" checked={billable} onChange={(e) => setBillable(e.target.checked)} /> Billable</label>
        {billable && <input className="pn-input w-[120px] text-right" name="rate" aria-label="Rate per hour" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Rate / h" />}
      </div>
      <div className="md:col-span-2 md:text-right"><SubmitButton>Log time</SubmitButton></div>
    </form>
  );
}

export function DeleteTime({ id }: { id: string }) {
  const [state, action] = useActionState(deleteTimeAction, undefined);
  return (
    <form action={action} onSubmit={(e) => { if (!confirm("Delete this time?")) e.preventDefault(); }} className="inline">
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="pn-btn pn-btn-ghost pn-btn-sm" pendingText="…" aria-label="Delete time">Delete</SubmitButton>
      {state?.error && <span className="ml-2 text-danger">{state.error}</span>}
    </form>
  );
}

type Entry = { id: string; date: string; who: string; project: string; notes: string; hours: string; rate: string; amountMinor: string; amount: string };

export function BillTimeForm({ customerId, entries, today, income, currency }: { customerId: string; entries: Entry[]; today: string; income: Opt[]; currency: string }) {
  const [state, action] = useActionState(billTimeAction, undefined);
  const [picked, setPicked] = useState<string[]>(entries.map((e) => e.id));
  const total = useMemo(() => entries.filter((e) => picked.includes(e.id)).reduce((s, e) => s + BigInt(e.amountMinor), 0n), [entries, picked]);
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="customerId" value={customerId} />
      {picked.map((id) => <input key={id} type="hidden" name="entry" value={id} />)}
      <FormMessage state={state} />
      <div className="pn-card overflow-x-auto">
        <table className="pn-table min-w-[720px]">
          <thead><tr><th className="w-10"><input type="checkbox" aria-label="Select all" checked={picked.length === entries.length} onChange={(e) => setPicked(e.target.checked ? entries.map((x) => x.id) : [])} /></th><th>Date</th><th>Who</th><th>Project</th><th>Notes</th><th className="pn-num">Hours</th><th className="pn-num">Rate</th><th className="pn-num">Amount</th></tr></thead>
          <tbody>{entries.map((e) => (
            <tr key={e.id}>
              <td><input type="checkbox" aria-label={`Bill ${e.date} ${e.notes}`} checked={picked.includes(e.id)} onChange={(ev) => toggle(e.id, ev.target.checked)} /></td>
              <td>{e.date}</td><td>{e.who}</td><td className="text-muted">{e.project}</td><td className="text-muted">{e.notes}</td>
              <td className="pn-num">{e.hours}</td><td className="pn-num">{e.rate}</td><td className="pn-num">{e.amount}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td colSpan={7}>To invoice</td><td className="pn-num">{formatAmount(total, currency, { symbol: true })}</td></tr></tfoot>
        </table>
      </div>
      <div className="pn-card grid gap-4 p-5 md:grid-cols-3 md:items-end">
        <div>
          <label className="pn-label" htmlFor="date">Invoice date</label>
          <input className="pn-input" type="date" id="date" name="date" defaultValue={today} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="incomeAccountId">Income account for time without a service</label>
          <select className="pn-input" id="incomeAccountId" name="incomeAccountId">
            <option value="">Services (default)</option>
            {income.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
        <div><SubmitButton disabled={picked.length === 0} pendingText="Creating…">Create invoice</SubmitButton></div>
      </div>
    </form>
  );
}

