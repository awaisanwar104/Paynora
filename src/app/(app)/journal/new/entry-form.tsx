"use client";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { postEntryAction } from "../actions";

type Account = { id: string; code: string; name: string; type: string };
type Line = { key: number; accountId: string; debit: string; credit: string; description: string; classId: string; locationId: string };
type Opt = { id: string; label: string };

let nextKey = 3;
const blank = (key: number): Line => ({ key, accountId: "", debit: "", credit: "", description: "", classId: "", locationId: "" });

function safeParse(v: string, cur: string): bigint | null {
  try {
    return parseAmount(v, cur) ?? 0n;
  } catch {
    return null;
  }
}

export function EntryForm({ accounts, currency, today, classes = [], locations = [], recurring, action: given }: {
  accounts: Account[]; currency: string; today: string; classes?: Opt[]; locations?: Opt[]; recurring?: boolean;
  action?: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const [state, action] = useActionState(given ?? postEntryAction, undefined);
  const [schedule, setSchedule] = useState({ name: "", every: "1", unit: "MONTH", endDate: "", remaining: "" });
  const [date, setDate] = useState(today);
  const [memo, setMemo] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<Line[]>([blank(1), blank(2)]);

  const totals = useMemo(() => {
    let d = 0n, c = 0n, bad = false;
    for (const l of lines) {
      const dv = safeParse(l.debit, currency), cv = safeParse(l.credit, currency);
      if (dv === null || cv === null) bad = true;
      d += dv ?? 0n;
      c += cv ?? 0n;
    }
    return { d, c, diff: d - c, bad };
  }, [lines, currency]);

  const update = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const balanced = !totals.bad && totals.d > 0n && totals.diff === 0n;
  const groups = ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"];
  const groupLabel: Record<string, string> = { ASSET: "Assets", LIABILITY: "Liabilities", EQUITY: "Equity", INCOME: "Income", EXPENSE: "Expenses" };

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify({ date, memo, reference, lines, ...schedule })} />
      <FormMessage state={state} />
      {recurring && (
        <div className="pn-card grid gap-5 p-6 md:grid-cols-[1fr_120px_150px_170px_150px]">
          <div><label className="pn-label" htmlFor="name">Template name</label><input className="pn-input" id="name" value={schedule.name} onChange={(e) => setSchedule({ ...schedule, name: e.target.value })} placeholder="Monthly depreciation of prepaid insurance" required /></div>
          <div><label className="pn-label" htmlFor="every">Every</label><input className="pn-input text-right" id="every" inputMode="numeric" value={schedule.every} onChange={(e) => setSchedule({ ...schedule, every: e.target.value })} /></div>
          <div>
            <label className="pn-label" htmlFor="unit">Period</label>
            <select className="pn-input" id="unit" value={schedule.unit} onChange={(e) => setSchedule({ ...schedule, unit: e.target.value })}>
              <option value="WEEK">Week(s)</option><option value="MONTH">Month(s)</option><option value="YEAR">Year(s)</option>
            </select>
          </div>
          <div><label className="pn-label" htmlFor="endDate">End date <span className="font-normal text-muted">(optional)</span></label><input className="pn-input" type="date" id="endDate" value={schedule.endDate} onChange={(e) => setSchedule({ ...schedule, endDate: e.target.value })} /></div>
          <div><label className="pn-label" htmlFor="remaining">Or stop after</label><input className="pn-input text-right" id="remaining" inputMode="numeric" placeholder="No limit" value={schedule.remaining} onChange={(e) => setSchedule({ ...schedule, remaining: e.target.value })} /></div>
        </div>
      )}
      <div className="pn-card grid gap-5 p-6 sm:grid-cols-[180px_180px_1fr]">
        <div>
          <label className="pn-label" htmlFor="date">{recurring ? "First entry on" : "Date"}</label>
          <input className="pn-input" type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="reference">Reference</label>
          <input className="pn-input" id="reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optional" />
        </div>
        <div>
          <label className="pn-label" htmlFor="memo">Memo</label>
          <input className="pn-input" id="memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="What is this entry for?" />
        </div>
      </div>

      <div className="pn-card overflow-x-auto">
        <table className="pn-table min-w-[760px]">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th className="w-[34%]">Account</th>
              <th>Description</th>
              {classes.length > 0 && <th className="w-[140px]">Class</th>}
              {locations.length > 0 && <th className="w-[140px]">Location</th>}
              <th className="pn-num w-[140px]">Debit</th>
              <th className="pn-num w-[140px]">Credit</th>
              <th className="w-10"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.key}>
                <td className="text-muted">{i + 1}</td>
                <td className="py-1.5">
                  <select aria-label={`Line ${i + 1} account`} className="pn-input" value={l.accountId} onChange={(e) => update(l.key, { accountId: e.target.value })}>
                    <option value="">Choose an account</option>
                    {groups.map((g) => (
                      <optgroup key={g} label={groupLabel[g]}>
                        {accounts.filter((a) => a.type === g).map((a) => (
                          <option key={a.id} value={a.id}>{a.code} · {a.name}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </td>
                <td className="py-1.5">
                  <input aria-label={`Line ${i + 1} description`} className="pn-input" value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} />
                </td>
                {classes.length > 0 && (
                  <td className="py-1.5">
                    <select aria-label={`Line ${i + 1} class`} className="pn-input" value={l.classId} onChange={(e) => update(l.key, { classId: e.target.value })}>
                      <option value="">—</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </td>
                )}
                {locations.length > 0 && (
                  <td className="py-1.5">
                    <select aria-label={`Line ${i + 1} location`} className="pn-input" value={l.locationId} onChange={(e) => update(l.key, { locationId: e.target.value })}>
                      <option value="">—</option>{locations.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </td>
                )}
                <td className="py-1.5">
                  <input aria-label={`Line ${i + 1} debit`} inputMode="decimal" className="pn-input text-right tabular-nums" value={l.debit}
                    onChange={(e) => update(l.key, { debit: e.target.value, credit: e.target.value ? "" : l.credit })} />
                </td>
                <td className="py-1.5">
                  <input aria-label={`Line ${i + 1} credit`} inputMode="decimal" className="pn-input text-right tabular-nums" value={l.credit}
                    onChange={(e) => update(l.key, { credit: e.target.value, debit: e.target.value ? "" : l.debit })} />
                </td>
                <td>
                  {lines.length > 2 && (
                    <button type="button" aria-label={`Remove line ${i + 1}`} className="pn-btn pn-btn-ghost pn-btn-sm px-2"
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>✕</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td>
                <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm -ml-3" onClick={() => setLines((ls) => [...ls, blank(nextKey++)])}>
                  + Add line
                </button>
              </td>
              <td className="text-right text-muted" colSpan={1 + (classes.length > 0 ? 1 : 0) + (locations.length > 0 ? 1 : 0)}>Total</td>
              <td className="pn-num">{formatAmount(totals.d, currency)}</td>
              <td className="pn-num">{formatAmount(totals.c, currency)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div aria-live="polite">
          {totals.bad ? (
            <span className="pn-badge pn-badge-danger">Check the amounts: one isn&apos;t a valid number</span>
          ) : balanced ? (
            <span className="pn-badge pn-badge-success">Balanced</span>
          ) : totals.d === 0n && totals.c === 0n ? (
            <span className="text-muted">Enter debits and credits. They must be equal.</span>
          ) : (
            <span className="pn-badge pn-badge-warning">Off by {formatAmount(totals.diff < 0n ? -totals.diff : totals.diff, currency, { symbol: true })}</span>
          )}
        </div>
        <SubmitButton disabled={!balanced || (recurring && !schedule.name.trim())} pendingText="Saving…">{recurring ? "Save recurring entry" : "Post entry"}</SubmitButton>
      </div>
    </form>
  );
}
