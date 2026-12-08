"use client";
import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { formatAmount } from "@/lib/money";
import { guessMapping, looksLikeOfx, parseCsv, parseOfx, rowsFromCsv, type CsvMapping, type DateFormat, type StatementRow } from "@/lib/banking/parse";
import { importAction } from "../actions";

type Acct = { id: string; label: string; isCard: boolean };

export function ImportForm({ accounts, accountId, currency }: { accounts: Acct[]; accountId?: string; currency: string }) {
  const [state, action] = useActionState(importAction, undefined);
  const [account, setAccount] = useState(accountId ?? accounts[0]?.id ?? "");
  const [fileName, setFileName] = useState("");
  const [format, setFormat] = useState<"csv" | "ofx">("csv");
  const [table, setTable] = useState<string[][]>([]);
  const [ofx, setOfx] = useState<{ rows: StatementRow[]; errors: string[] } | null>(null);
  const [map, setMap] = useState<CsvMapping | null>(null);
  const [readError, setReadError] = useState("");

  async function onFile(f: File | undefined) {
    setReadError(""); setTable([]); setOfx(null); setMap(null);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setReadError("That file is over 5 MB. Export a shorter date range."); return; }
    setFileName(f.name);
    const text = await f.text();
    if (looksLikeOfx(text) || /\.(ofx|qfx)$/i.test(f.name)) {
      setFormat("ofx"); setOfx(parseOfx(text, currency));
    } else {
      const t = parseCsv(text);
      if (t.length === 0) { setReadError("The file is empty."); return; }
      setFormat("csv"); setTable(t); setMap(guessMapping(t));
    }
  }

  const parsed = useMemo(() => (format === "ofx" ? ofx : table.length && map ? rowsFromCsv(table, map, currency) : null), [format, ofx, table, map, currency]);
  const rows = parsed?.rows ?? [];
  const totalIn = rows.filter((r) => r.amount > 0n).reduce((s, r) => s + r.amount, 0n);
  const totalOut = rows.filter((r) => r.amount < 0n).reduce((s, r) => s - r.amount, 0n);
  const cols = (table[0] ?? []).map((h, i) => ({ i, label: map?.hasHeader ? h || `Column ${i + 1}` : `Column ${i + 1} (${h.slice(0, 18)})` }));
  const set = (patch: Partial<CsvMapping>) => setMap((m) => (m ? { ...m, ...patch } : m));
  const isCard = accounts.find((a) => a.id === account)?.isCard;
  const m = (v: bigint) => formatAmount(v, currency, { symbol: true });

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify({ accountId: account, fileName, format, rows: rows.map((r) => ({ ...r, amount: String(r.amount) })) })} />
      <FormMessage state={state} />
      <section className="pn-card grid gap-5 p-6 md:grid-cols-2">
        <div>
          <label className="pn-label" htmlFor="account">Account</label>
          <select id="account" className="pn-input" value={account} onChange={(e) => setAccount(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="file">Statement file</label>
          <input id="file" type="file" accept=".csv,.txt,.ofx,.qfx,text/csv" className="pn-input" onChange={(e) => onFile(e.target.files?.[0])} />
          <p className="pn-hint">CSV, OFX or QFX, as downloaded from your bank. Lines already imported are skipped.</p>
        </div>
        {readError && <p className="pn-alert pn-alert-error md:col-span-2">{readError}</p>}
      </section>

      {format === "csv" && map && (
        <section className="pn-card grid gap-4 p-6 md:grid-cols-3 xl:grid-cols-6">
          <h2 className="text-[16px] md:col-span-3 xl:col-span-6">Columns</h2>
          <ColSelect id="mapDate" label="Date" value={map.date} cols={cols} onChange={(v) => set({ date: v })} />
          <ColSelect id="mapDesc" label="Description" value={map.description} cols={cols} onChange={(v) => set({ description: v })} />
          <div>
            <label className="pn-label" htmlFor="mapMode">Amounts</label>
            <select id="mapMode" className="pn-input" value={map.amount >= 0 ? "one" : "two"} onChange={(e) => set(e.target.value === "one" ? { amount: Math.max(0, map.debit), debit: -1, credit: -1 } : { amount: -1, debit: 0, credit: 0 })}>
              <option value="one">One column (+ / −)</option>
              <option value="two">Money out and in columns</option>
            </select>
          </div>
          {map.amount >= 0 ? (
            <ColSelect id="mapAmount" label="Amount" value={map.amount} cols={cols} onChange={(v) => set({ amount: v })} />
          ) : (
            <>
              <ColSelect id="mapOut" label="Money out" value={map.debit} cols={cols} onChange={(v) => set({ debit: v })} />
              <ColSelect id="mapIn" label="Money in" value={map.credit} cols={cols} onChange={(v) => set({ credit: v })} />
            </>
          )}
          <div>
            <label className="pn-label" htmlFor="mapDateFmt">Date order</label>
            <select id="mapDateFmt" className="pn-input" value={map.dateFormat} onChange={(e) => set({ dateFormat: e.target.value as DateFormat })}>
              <option value="ymd">Year-month-day</option>
              <option value="mdy">Month/day/year</option>
              <option value="dmy">Day/month/year</option>
            </select>
          </div>
          <div className="grid content-end gap-2 md:col-span-3 xl:col-span-6 sm:flex sm:gap-6">
            <label className="flex items-center gap-2"><input type="checkbox" checked={map.hasHeader} onChange={(e) => set({ hasHeader: e.target.checked })} /> First row is headings</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={map.flipSign} onChange={(e) => set({ flipSign: e.target.checked })} /> Flip signs {isCard && <span className="text-muted">(card statements often show charges as positive)</span>}</label>
          </div>
        </section>
      )}

      {parsed && (
        <section className="pn-card overflow-hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-3 px-5 pt-4">
            <h2 className="text-[16px]">Preview</h2>
            <p className="text-[13px] text-muted">{rows.length} lines · money in {m(totalIn)} · money out {m(totalOut)}</p>
          </div>
          {parsed.errors.length > 0 && (
            <div className="mx-5 mt-3 pn-alert pn-alert-error">
              {parsed.errors.length} line{parsed.errors.length === 1 ? "" : "s"} can&apos;t be read and will be skipped: {parsed.errors.slice(0, 3).join("; ")}{parsed.errors.length > 3 ? "…" : ""}
            </div>
          )}
          <table className="pn-table mt-3">
            <thead><tr><th>Date</th><th>Description</th><th className="pn-num">Amount</th></tr></thead>
            <tbody>
              {rows.slice(0, 15).map((r, i) => (
                <tr key={i}><td className="text-muted">{r.date}</td><td>{r.description}</td><td className={`pn-num ${r.amount > 0n ? "text-success" : ""}`}>{m(r.amount)}</td></tr>
              ))}
            </tbody>
          </table>
          {rows.length > 15 && <p className="px-5 py-3 text-[13px] text-muted">…and {rows.length - 15} more.</p>}
        </section>
      )}

      <div className="flex items-center gap-4">
        <SubmitButton disabled={!account || rows.length === 0} pendingText="Importing…">Import {rows.length || ""} line{rows.length === 1 ? "" : "s"}</SubmitButton>
        <p className="text-[13px] text-muted">Nothing is posted yet: lines wait in For review, with suggested categories.</p>
      </div>
    </form>
  );
}

function ColSelect({ id, label, value, cols, onChange }: { id: string; label: string; value: number; cols: { i: number; label: string }[]; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="pn-label" htmlFor={id}>{label}</label>
      <select id={id} className="pn-input" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        <option value={-1}>Choose…</option>
        {cols.map((c) => <option key={c.i} value={c.i}>{c.label}</option>)}
      </select>
    </div>
  );
}
