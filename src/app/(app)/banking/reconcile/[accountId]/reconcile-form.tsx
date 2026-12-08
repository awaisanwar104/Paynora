"use client";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { finishReconcileAction } from "../../actions";

export type RecLine = { id: string; date: string; label: string; amount: string; ticked: boolean };

export function ReconcileForm({ accountId, statementDate, balance, beginning, lines, currency, isCard }: {
  accountId: string; statementDate: string; balance: string; beginning: string; lines: RecLine[]; currency: string; isCard: boolean;
}) {
  const [state, action] = useActionState(finishReconcileAction, undefined);
  const [ending, setEnding] = useState(balance);
  const [ticked, setTicked] = useState(() => new Set(lines.filter((l) => l.ticked).map((l) => l.id)));
  const m = (v: bigint) => formatAmount(v, currency, { symbol: true });
  const calc = useMemo(() => {
    let inc = 0n, dec = 0n;
    for (const l of lines) if (ticked.has(l.id)) { const a = BigInt(l.amount); if (a > 0n) inc += a; else dec -= a; }
    let end: bigint | null = null;
    try { end = parseAmount(ending, currency); } catch { end = null; }
    const cleared = BigInt(beginning) + inc - dec;
    return { inc, dec, cleared, diff: end === null ? null : end - cleared };
  }, [lines, ticked, ending, beginning, currency]);
  const toggle = (id: string) => setTicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ups = lines.filter((l) => BigInt(l.amount) > 0n);
  const downs = lines.filter((l) => BigInt(l.amount) < 0n);
  const [upLabel, downLabel] = isCard ? ["Charges", "Payments and credits"] : ["Deposits and other credits", "Checks and payments"];

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify({ accountId, statementDate, statementBalance: ending, lineIds: [...ticked] })} />
      <FormMessage state={state} />
      <section className="pn-card sticky top-16 z-[5] grid gap-4 p-5 sm:grid-cols-5">
        <Fig label="Beginning balance" v={m(BigInt(beginning))} />
        <Fig label={`${upLabel} ticked`} v={`+${m(calc.inc)}`} />
        <Fig label={`${downLabel} ticked`} v={`−${m(calc.dec)}`} />
        <div>
          <label className="text-[13px] text-muted" htmlFor="ending">Statement ending balance</label>
          <input id="ending" className="pn-input mt-1 text-right font-semibold" inputMode="decimal" value={ending} onChange={(e) => setEnding(e.target.value)} />
        </div>
        <div className={`rounded-lg p-3 ${calc.diff === 0n ? "bg-success-soft" : "bg-warning-soft"}`}>
          <p className="text-[13px] text-muted">Difference</p>
          <p className={`text-[22px] font-semibold tabular-nums ${calc.diff === 0n ? "text-success" : "text-warning"}`}>{calc.diff === null ? "—" : m(calc.diff)}</p>
        </div>
      </section>
      {[[upLabel, ups], [downLabel, downs]].map(([title, list]) => (
        <section key={title as string} className="pn-card overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4">
            <h2 className="text-[16px]">{title as string}</h2>
            {(list as RecLine[]).length > 0 && (
              <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm" onClick={() => setTicked((s) => { const n = new Set(s); const all = (list as RecLine[]).every((l) => n.has(l.id)); (list as RecLine[]).forEach((l) => (all ? n.delete(l.id) : n.add(l.id))); return n; })}>
                Tick all / none
              </button>
            )}
          </div>
          {(list as RecLine[]).length === 0 ? <p className="p-5 text-muted">None.</p> : (
            <table className="pn-table mt-3">
              <thead><tr><th className="w-10" /><th>Date</th><th>Description</th><th className="pn-num">Amount</th></tr></thead>
              <tbody>
                {(list as RecLine[]).map((l) => (
                  <tr key={l.id} onClick={() => toggle(l.id)} className="cursor-pointer">
                    <td><input type="checkbox" aria-label={`Clear ${l.label}`} checked={ticked.has(l.id)} onChange={() => toggle(l.id)} onClick={(e) => e.stopPropagation()} /></td>
                    <td className="text-muted whitespace-nowrap">{l.date}</td>
                    <td>{l.label}</td>
                    <td className="pn-num">{formatAmount(BigInt(l.amount) < 0n ? -BigInt(l.amount) : BigInt(l.amount), currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}
      <div className="flex items-center gap-4">
        <SubmitButton disabled={calc.diff !== 0n} pendingText="Finishing…">Finish reconciliation</SubmitButton>
        <p className="text-[13px] text-muted">{calc.diff === 0n ? "Everything agrees with the statement." : "Tick lines until the difference is zero. A line missing from your books? Add it, then come back."}</p>
      </div>
    </form>
  );
}

function Fig({ label, v }: { label: string; v: string }) {
  return <div><p className="text-[13px] text-muted">{label}</p><p className="mt-1 text-[18px] font-semibold tabular-nums">{v}</p></div>;
}
