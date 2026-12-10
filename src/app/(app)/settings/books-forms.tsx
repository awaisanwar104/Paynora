"use client";
import { useActionState, useState } from "react";
import Image from "next/image";
import { FormMessage, SubmitButton } from "@/components/form";
import { confirmTwoFactorAction, disableTwoFactorAction, importAction, saveBudgetAction, saveRateAction, saveTagAction, startTwoFactorAction, type ImportState } from "./books-actions";

export function TagAddForm({ kind }: { kind: "class" | "location" }) {
  const [state, action] = useActionState(saveTagAction, undefined);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1"><label className="pn-label" htmlFor={`new-${kind}`}>New {kind}</label><input className="pn-input" id={`new-${kind}`} name="name" key={state?.ok} defaultValue={state?.values?.name} placeholder={kind === "class" ? "e.g. Consulting" : "e.g. Lahore branch"} required /></div>
        <SubmitButton>Add</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function TagRow({ kind, id, name, isActive }: { kind: string; id: string; name: string; isActive: boolean }) {
  const [state, action] = useActionState(saveTagAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 py-2">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
      <input className="pn-input max-w-[240px]" name="name" defaultValue={name} aria-label={`Name of ${name}`} />
      <SubmitButton className="pn-btn pn-btn-sm pn-btn-secondary">Rename</SubmitButton>
      <input type="hidden" name="active" value={isActive ? "0" : "1"} />
      <button name="toggle" value="1" className="pn-btn pn-btn-sm pn-btn-secondary">{isActive ? "Make inactive" : "Make active"}</button>
      {!isActive && <span className="text-[13px] text-muted">Inactive</span>}
      {state?.error && <span role="alert" className="text-[13px] text-danger">{state.error}</span>}
    </form>
  );
}

export function RateForm({ home, currencies, today }: { home: string; currencies: string[]; today: string }) {
  const [state, action] = useActionState(saveRateAction, undefined);
  return (
    <form action={action} className="grid gap-3">
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="pn-label" htmlFor="fx-cur">Currency</label>
          <input className="pn-input w-[110px] uppercase" id="fx-cur" name="currency" list="fx-currencies" maxLength={3} defaultValue={state?.values?.currency} required placeholder="EUR" />
          <datalist id="fx-currencies">{currencies.filter((c) => c !== home).map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div><label className="pn-label" htmlFor="fx-date">From</label><input className="pn-input" type="date" id="fx-date" name="date" defaultValue={state?.values?.date ?? today} required /></div>
        <div><label className="pn-label" htmlFor="fx-rate">{home} per 1 unit</label><input className="pn-input w-[160px]" id="fx-rate" name="rate" inputMode="decimal" defaultValue={state?.values?.rate} placeholder="1.08" required /></div>
        <SubmitButton>Save rate</SubmitButton>
      </div>
    </form>
  );
}

type BudgetAccount = { id: string; code: string; name: string; type: "INCOME" | "EXPENSE" };

export function BudgetEditor({ id, name, fiscalYear, classId, locationId, accounts, months, amounts, classes, locations, years }: {
  id?: string; name: string; fiscalYear: number; classId: string; locationId: string; accounts: BudgetAccount[]; months: string[];
  amounts: Record<string, string[]>; classes: { id: string; name: string }[]; locations: { id: string; name: string }[]; years: number[];
}) {
  const [state, action] = useActionState(saveBudgetAction, undefined);
  const [grid, setGrid] = useState<Record<string, string[]>>(() => Object.fromEntries(accounts.map((a) => [a.id, amounts[a.id] ?? Array(12).fill("")])));
  const set = (acc: string, i: number, v: string) => setGrid((g) => ({ ...g, [acc]: g[acc].map((x, j) => (j === i ? v : x)) }));
  const fill = (acc: string) => setGrid((g) => ({ ...g, [acc]: Array(12).fill(g[acc].find((x) => x.trim()) ?? "") }));
  const groups: [string, BudgetAccount[]][] = [["Income", accounts.filter((a) => a.type === "INCOME")], ["Expenses", accounts.filter((a) => a.type === "EXPENSE")]];
  return (
    <form action={action} className="grid gap-5">
      {id && <input type="hidden" name="id" value={id} />}
      <FormMessage state={state} />
      <div className="pn-card grid gap-4 p-5 sm:grid-cols-4">
        <div className="sm:col-span-2"><label className="pn-label" htmlFor="b-name">Name</label><input className="pn-input" id="b-name" name="name" defaultValue={name} required placeholder="FY plan" /></div>
        <div><label className="pn-label" htmlFor="b-year">Fiscal year starting</label><select className="pn-input" id="b-year" name="fiscalYear" defaultValue={fiscalYear}>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
        <div />
        {classes.length > 0 && <div><label className="pn-label" htmlFor="b-class">Class</label><select className="pn-input" id="b-class" name="classId" defaultValue={classId}><option value="">Whole company</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
        {locations.length > 0 && <div><label className="pn-label" htmlFor="b-loc">Location</label><select className="pn-input" id="b-loc" name="locationId" defaultValue={locationId}><option value="">Whole company</option>{locations.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
      </div>
      <p className="text-[13px] text-muted">Enter each month&apos;s amount. Type the first month and press <strong>Fill</strong> to copy it across the year. Rows left blank are not budgeted.</p>
      <div className="pn-card overflow-x-auto">
        <table className="pn-table text-[13px]">
          <thead><tr><th className="sticky left-0 bg-surface">Account</th>{months.map((m) => <th key={m} className="pn-num">{m}</th>)}<th /></tr></thead>
          <tbody>
            {groups.map(([label, list]) => list.length > 0 && [
              <tr key={label}><td colSpan={14} className="font-medium">{label}</td></tr>,
              ...list.map((a) => (
                <tr key={a.id}>
                  <td className="sticky left-0 whitespace-nowrap bg-surface"><input type="hidden" name="account" value={a.id} />{a.code} {a.name}</td>
                  {grid[a.id].map((v, i) => (
                    <td key={i} className="p-1"><input className="pn-input w-[92px] px-2 text-right" name={`m_${a.id}_${i}`} value={v} onChange={(e) => set(a.id, i, e.target.value)} inputMode="decimal" aria-label={`${a.name} ${months[i]}`} /></td>
                  ))}
                  <td><button type="button" className="pn-btn pn-btn-sm pn-btn-secondary" onClick={() => fill(a.id)}>Fill</button></td>
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      <div><SubmitButton>Save budget</SubmitButton></div>
    </form>
  );
}

/** One panel for both states, so the recovery codes stay on screen after the page refreshes. */
export function TwoFactorPanel({ enabled, status, qr, secret }: { enabled: boolean; status: React.ReactNode; qr: string | null; secret: string | null }) {
  const [startState, start] = useActionState(startTwoFactorAction, undefined);
  const [state, confirmAction] = useActionState(confirmTwoFactorAction, undefined);
  if (state && "codes" in state && state.codes) {
    return (
      <div className="grid gap-3">
        <p role="status" className="text-success">Two-step login is on.</p>
        <p>Save these recovery codes somewhere safe. Each works once if you lose your phone. They won&apos;t be shown again.</p>
        <ul className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-4 font-mono text-[14px] sm:grid-cols-5">{state.codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div><a href="/settings/security" className="pn-btn pn-btn-primary">I&apos;ve saved them</a></div>
      </div>
    );
  }
  if (enabled) return <div className="grid gap-4"><p>{status}</p><TwoFactorDisable /></div>;
  if (!qr || !secret) {
    return (
      <form action={start} className="grid gap-3">
        <FormMessage state={startState} />
        <div><SubmitButton>Set up two-step login</SubmitButton></div>
      </form>
    );
  }
  return (
    <form action={confirmAction} className="grid gap-4">
      <ol className="grid list-decimal gap-1 pl-5">
        <li>Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</li>
        <li>Scan this code, or type the key below.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <Image src={qr} alt="QR code for your authenticator app" width={200} height={200} unoptimized className="rounded-lg border border-line bg-white p-2" />
      <p className="text-[13px]">Key: <code className="select-all break-all font-mono">{secret.replace(/(.{4})/g, "$1 ").trim()}</code></p>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="pn-label" htmlFor="tf-code">Code from the app</label><input className="pn-input w-[140px] tracking-widest" id="tf-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /></div>
        <SubmitButton>Turn on</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function TwoFactorDisable() {
  const [state, action] = useActionState(disableTwoFactorAction, undefined);
  return (
    <form action={action} className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="pn-label" htmlFor="tf-off">Current code</label><input className="pn-input w-[180px]" id="tf-off" name="code" autoComplete="one-time-code" required /></div>
        <SubmitButton className="pn-btn pn-btn-danger">Turn off two-step login</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

const LABELS = { customers: "Customers", vendors: "Vendors", products: "Products and services" } as const;

export function ImportWizard({ fields, incomeAccounts }: { fields: Record<string, { key: string; label: string; required?: boolean }[]>; incomeAccounts: { id: string; label: string }[] }) {
  const [state, action] = useActionState<ImportState, FormData>(importAction, undefined);
  const [kind, setKind] = useState<keyof typeof LABELS>("customers");
  const p = state?.preview;
  if (state?.done) {
    return (
      <div className="grid gap-3">
        <p role="status" className="text-success">{state.ok}</p>
        <div><a href="/settings/import" className="pn-btn pn-btn-secondary">Import another file</a></div>
      </div>
    );
  }
  if (p) {
    const good = p.rows.filter((r) => !r.error && !r.duplicate).length;
    return (
      <form action={action} className="grid gap-4">
        <input type="hidden" name="kind" value={p.kind} /><input type="hidden" name="text" value={state?.text ?? ""} /><input type="hidden" name="mapped" value="1" />
        <FormMessage state={state} />
        <section className="pn-card p-5">
          <h2 className="mb-3 text-[17px]">Match the columns</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {fields[p.kind].map((f) => (
              <div key={f.key}>
                <label className="pn-label" htmlFor={`col-${f.key}`}>{f.label}{f.required && " *"}</label>
                <select className="pn-input" id={`col-${f.key}`} name={`col_${f.key}`} defaultValue={p.columns[f.key] ?? ""}>
                  <option value="">— not in file —</option>
                  {p.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </div>
            ))}
            {p.kind === "products" && incomeAccounts.length > 0 && (
              <div><label className="pn-label" htmlFor="imp-income">Income account</label><select className="pn-input" id="imp-income" name="incomeAccountId">{incomeAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></div>
            )}
          </div>
          <div className="mt-3"><button name="step" value="preview" className="pn-btn pn-btn-sm pn-btn-secondary">Check again</button></div>
        </section>
        <p><strong>{good}</strong> of {p.rows.length} rows are ready. Duplicates are skipped, never overwritten.</p>
        <div className="pn-card max-h-[420px] overflow-auto">
          <table className="pn-table text-[13px]">
            <thead><tr><th>Row</th>{fields[p.kind].filter((f) => p.columns[f.key] !== undefined).map((f) => <th key={f.key}>{f.label}</th>)}<th>Check</th></tr></thead>
            <tbody>
              {p.rows.slice(0, 200).map((r) => (
                <tr key={r.line}>
                  <td className="text-muted">{r.line}</td>
                  {fields[p.kind].filter((f) => p.columns[f.key] !== undefined).map((f) => <td key={f.key}>{r.values[f.key]}</td>)}
                  <td>{r.error ? <span className="text-danger">{r.error}</span> : r.duplicate ? <span className="text-warning">Already exists</span> : <span className="text-success">OK</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-2">
          <button name="step" value="import" className="pn-btn pn-btn-primary" disabled={good === 0}>Import {good} {LABELS[p.kind].toLowerCase()}</button>
          <a href="/settings/import" className="pn-btn pn-btn-secondary">Start over</a>
        </div>
      </form>
    );
  }
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="step" value="preview" />
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-4">
        {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
          <label key={k} className="flex items-center gap-2"><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{LABELS[k]}</label>
        ))}
      </div>
      <div><label className="pn-label" htmlFor="imp-file">CSV file</label><input className="pn-input" type="file" id="imp-file" name="file" accept=".csv,text/csv" required /></div>
      <p className="text-[13px] text-muted">Columns PAYNORA looks for: {fields[kind].map((f) => f.label).join(", ")}. The first row must be headings.</p>
      <div><SubmitButton>Check file</SubmitButton></div>
    </form>
  );
}
