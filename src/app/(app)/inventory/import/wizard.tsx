"use client";
import { useActionState } from "react";
import Link from "next/link";
import { FormMessage, SubmitButton } from "@/components/form";
import { inventoryImportAction, type InvImportState } from "../actions";

/** Upload → match columns and check every row → import. */
export function InventoryImport({ fields, sources }: {
  fields: { key: string; label: string; required?: boolean }[]; sources: { id: string; label: string }[];
}) {
  const [state, action] = useActionState<InvImportState, FormData>(inventoryImportAction, undefined);
  const p = state?.preview;
  if (state?.done) {
    return (
      <div className="grid gap-3">
        <p role="status" className="text-success">{state.ok}</p>
        <div className="flex gap-2"><Link href="/inventory" className="pn-btn pn-btn-primary">See inventory</Link>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload clears the wizard */}
          <a href="/inventory/import" className="pn-btn pn-btn-secondary">Import another file</a></div>
      </div>
    );
  }
  if (p) {
    const ready = p.rows.filter((r) => !r.error);
    const existing = ready.filter((r) => r.existingId).length;
    const shown = fields.filter((f) => p.columns[f.key] !== undefined);
    return (
      <form action={action} className="grid gap-4">
        <input type="hidden" name="text" value={state?.text ?? ""} /><input type="hidden" name="mapped" value="1" />
        <FormMessage state={state} />
        <section className="pn-card p-5">
          <h2 className="mb-3 text-[17px]">Match the columns</h2>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {fields.map((f) => (
              <div key={f.key}>
                <label className="pn-label" htmlFor={`col-${f.key}`}>{f.label}{f.required && " *"}</label>
                <select className="pn-input" id={`col-${f.key}`} name={`col_${f.key}`} defaultValue={p.columns[f.key] ?? ""}>
                  <option value="">— not in file —</option>
                  {p.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="mt-3"><button name="step" value="preview" className="pn-btn pn-btn-sm pn-btn-secondary">Check again</button></div>
        </section>
        <section className="pn-card grid gap-4 p-5 sm:grid-cols-2">
          <fieldset>
            <legend className="pn-label">Items that already exist (same SKU or name)</legend>
            <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="existing" value="skip" defaultChecked /> Skip them</label>
            <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="existing" value="update" /> Update their details (stock isn&apos;t changed)</label>
          </fieldset>
          <div>
            <label className="pn-label" htmlFor="imp-source">Stock for new items was paid for from</label>
            <select className="pn-input" id="imp-source" name="source" defaultValue="opening">
              <option value="opening">Already owned (opening stock)</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <label className="mt-2 flex items-center gap-2 text-[14px]"><input type="checkbox" name="createChannels" value="1" defaultChecked /> Add channels named in the file that don&apos;t exist yet</label>
          </div>
        </section>
        <p data-testid="import-summary"><strong>{ready.length}</strong> of {p.rows.length} rows are ready{existing ? ` (${existing} already exist)` : ""}. Rows with a problem are left out.</p>
        <div className="pn-card max-h-[420px] overflow-auto">
          <table className="pn-table text-[13px]" data-testid="import-preview">
            <thead><tr><th>Row</th>{shown.map((f) => <th key={f.key}>{f.label}</th>)}<th>Check</th></tr></thead>
            <tbody>
              {p.rows.slice(0, 300).map((r) => (
                <tr key={r.line}>
                  <td className="text-muted">{r.line}</td>
                  {shown.map((f) => <td key={f.key}>{r.values[f.key]}</td>)}
                  <td>{r.error ? <span className="text-danger">{r.error}</span> : r.existingId ? <span className="text-warning">Already exists</span> : <span className="text-success">New</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-2">
          <button name="step" value="import" className="pn-btn pn-btn-primary" disabled={ready.length === 0}>Import {ready.length} row{ready.length === 1 ? "" : "s"}</button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload clears the wizard */}
          <a href="/inventory/import" className="pn-btn pn-btn-secondary">Start over</a>
        </div>
      </form>
    );
  }
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="step" value="preview" />
      <FormMessage state={state} />
      <div><label className="pn-label" htmlFor="imp-file">CSV file</label><input className="pn-input" type="file" id="imp-file" name="file" accept=".csv,text/csv" required /></div>
      <p className="text-[13px] text-muted">The first row must be headings. PAYNORA looks for: {fields.map((f) => f.label).join(", ")}. Only Name is required; Quantity defaults to 1.</p>
      <div><SubmitButton>Check file</SubmitButton></div>
    </form>
  );
}
