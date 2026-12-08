"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { addDays } from "@/lib/documents/calc";

type Opt = { id: string; label: string };
type Vendor = { id: string; displayName: string; terms: number | null };
type Line = { key: number; accountId: string; description: string; amount: string };
let nextKey = 10;

/** Category lines for bills (owed to a vendor) and expenses (paid now). */
export function SpendForm({
  kind, vendors, categories, payAccounts = [], projects = [], currency, today, defaultTerms, vendorId, projectId: initialProject, action,
}: {
  kind: "bill" | "expense"; vendors: Vendor[]; categories: Opt[]; payAccounts?: Opt[]; projects?: Opt[]; projectId?: string;
  currency: string; today: string; defaultTerms: number; vendorId?: string; action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const isBill = kind === "bill";
  const [party, setParty] = useState(vendorId ?? "");
  const [date, setDate] = useState(today);
  const [dueTouched, setDueTouched] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [accountId, setAccountId] = useState(payAccounts[0]?.id ?? "");
  const [reference, setReference] = useState("");
  const [memo, setMemo] = useState("");
  const [projectId, setProjectId] = useState(initialProject ?? "");
  const [lines, setLines] = useState<Line[]>([{ key: 1, accountId: "", description: "", amount: "" }, { key: 2, accountId: "", description: "", amount: "" }]);

  const terms = vendors.find((v) => v.id === party)?.terms ?? defaultTerms;
  let autoDue = "";
  try { autoDue = addDays(new Date(date + "T00:00:00Z"), terms).toISOString().slice(0, 10); } catch { /* invalid date while typing */ }
  const due = dueTouched ? dueDate : autoDue;

  const { total, bad } = useMemo(() => {
    let total = 0n, bad = false;
    for (const l of lines) {
      try {
        const v = parseAmount(l.amount, currency) ?? 0n;
        if (v < 0n) bad = true;
        if (v > 0n && !l.accountId) bad = true;
        total += v;
      } catch { bad = true; }
    }
    return { total, bad };
  }, [lines, currency]);
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <form action={formAction} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify({ partyId: party, date, dueDate: isBill ? due : undefined, accountId, reference, memo, projectId, lines })} />
      <FormMessage state={state} />
      <section className="pn-card grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-4">
        <div className="xl:col-span-2">
          <label className="pn-label" htmlFor="party">Vendor {!isBill && <span className="font-normal text-muted">(optional)</span>}</label>
          <select className="pn-input" id="party" value={party} onChange={(e) => setParty(e.target.value)} required={isBill}>
            <option value="">{isBill ? "Choose a vendor…" : "No vendor"}</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.displayName}</option>)}
          </select>
          {isBill && vendors.length === 0 && <p className="pn-hint">No vendors yet. <Link className="text-brand-text underline" href="/expenses/vendors/new">Add one first.</Link></p>}
        </div>
        {!isBill && (
          <div className="xl:col-span-2">
            <label className="pn-label" htmlFor="account">Paid from</label>
            <select className="pn-input" id="account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {payAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="pn-label" htmlFor="date">{isBill ? "Bill date" : "Payment date"}</label>
          <input className="pn-input" type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        {isBill && (
          <div>
            <label className="pn-label" htmlFor="dueDate">Due date</label>
            <input className="pn-input" type="date" id="dueDate" value={due} onChange={(e) => { setDueTouched(true); setDueDate(e.target.value); }} />
            <p className="pn-hint">{dueTouched ? "Set by you" : `Net ${terms} days`}</p>
          </div>
        )}
        <div>
          <label className="pn-label" htmlFor="reference">{isBill ? "Bill no." : "Reference"} <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={isBill ? "Vendor's invoice no." : "Receipt no."} />
        </div>
        {projects.length > 0 && (
          <div>
            <label className="pn-label" htmlFor="project">Project <span className="font-normal text-muted">(optional)</span></label>
            <select className="pn-input" id="project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
        )}
      </section>

      <section className="pn-card overflow-x-auto">
        <table className="pn-table min-w-[720px]">
          <thead><tr><th className="w-[300px]">Category</th><th>Description</th><th className="w-[160px] pn-num">Amount</th><th className="w-10" /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.key}>
                <td className="py-2">
                  <select className="pn-input" aria-label={`Line ${i + 1} category`} value={l.accountId} onChange={(e) => update(l.key, { accountId: e.target.value })}>
                    <option value="">Choose…</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </td>
                <td className="py-2"><input className="pn-input" aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} /></td>
                <td className="py-2"><input className="pn-input text-right" inputMode="decimal" placeholder="0.00" aria-label={`Line ${i + 1} amount`} value={l.amount} onChange={(e) => update(l.key, { amount: e.target.value })} /></td>
                <td className="text-right">
                  {lines.length > 1 && <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>×</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-6 p-5">
          <button type="button" className="pn-btn pn-btn-secondary pn-btn-sm" onClick={() => setLines((ls) => [...ls, { key: nextKey++, accountId: "", description: "", amount: "" }])}>+ Add line</button>
          <p className="text-[16px]"><span className="mr-6 text-muted">Total</span><span className="text-[20px] font-semibold tabular-nums">{formatAmount(total, currency, { symbol: true })}</span></p>
        </div>
      </section>

      <section className="pn-card p-6">
        <label className="pn-label" htmlFor="memo">Memo <span className="font-normal text-muted">(optional)</span></label>
        <textarea className="pn-input" id="memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </section>

      <div className="flex items-center gap-4">
        <SubmitButton disabled={(isBill && !party) || (!isBill && !accountId) || bad || total <= 0n} pendingText="Saving…">{isBill ? "Save bill" : "Save expense"}</SubmitButton>
        <p className="text-[13px] text-muted">{isBill ? "Saving records what you owe: expenses up, accounts payable up." : "Saving records the spend and takes it out of the account it was paid from."}</p>
      </div>
    </form>
  );
}
