"use client";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { payLiabilitiesAction, payRunAction, saveEmployeeAction, saveItemAction, saveSettingsAction, type PreviewState } from "./actions";

type Opt = { id: string; label: string };
const v = (s: FormState, k: string, d = "") => s?.values?.[k] ?? d;

// ---------------------------------------------------------------- settings

export function SettingsForm({ frequencies, expense, liability, payFrom, current }: {
  frequencies: { value: string; label: string }[]; expense: Opt[]; liability: Opt[]; payFrom: Opt[];
  current: { frequency: string; wagesAccountId: string; employerTaxAccountId: string; liabilityAccountId: string; defaultPayFromId: string } | null;
}) {
  const [state, action] = useActionState(saveSettingsAction, undefined);
  const pick = (k: keyof NonNullable<typeof current>, fallback: string) => v(state, k, current?.[k] ?? fallback);
  const find = (opts: Opt[], word: RegExp) => opts.find((o) => word.test(o.label))?.id ?? opts[0]?.id ?? "";
  return (
    <form action={action} className="pn-card grid gap-5 p-6 md:grid-cols-2">
      {current && <input type="hidden" name="existing" value="1" />}
      <div className="md:col-span-2"><FormMessage state={state} /></div>
      <div>
        <label className="pn-label" htmlFor="frequency">How often you pay</label>
        <select className="pn-input" id="frequency" name="frequency" defaultValue={pick("frequency", "MONTHLY")}>
          {frequencies.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>
      <div>
        <label className="pn-label" htmlFor="defaultPayFromId">Pay comes out of</label>
        <select className="pn-input" id="defaultPayFromId" name="defaultPayFromId" defaultValue={pick("defaultPayFromId", find(payFrom, /checking|bank/i))}>
          {payFrom.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </div>
      <div>
        <label className="pn-label" htmlFor="wagesAccountId">Wages account</label>
        <select className="pn-input" id="wagesAccountId" name="wagesAccountId" defaultValue={pick("wagesAccountId", find(expense, /wage|salar/i))}>
          {expense.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        <p className="pn-hint">Gross pay is posted here.</p>
      </div>
      <div>
        <label className="pn-label" htmlFor="employerTaxAccountId">Employer taxes account</label>
        <select className="pn-input" id="employerTaxAccountId" name="employerTaxAccountId" defaultValue={pick("employerTaxAccountId", expense.find((o) => /payroll tax/i.test(o.label))?.id ?? "")}>
          <option value="">Create “Payroll taxes” for me</option>
          {expense.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        <p className="pn-hint">What the company pays on top of wages.</p>
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="liabilityAccountId">Payroll liabilities account</label>
        <select className="pn-input" id="liabilityAccountId" name="liabilityAccountId" defaultValue={pick("liabilityAccountId", find(liability, /payroll/i))}>
          {liability.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        <p className="pn-hint">Taxes and deductions you hold until you pay them over.</p>
      </div>
      <div className="md:col-span-2"><SubmitButton>{current ? "Save settings" : "Set up payroll"}</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------- employees

export function EmployeeForm({ employee, today }: {
  employee?: { id: string; firstName: string; lastName: string; email: string; phone: string; address: string; jobTitle: string; payType: string; payRate: string; defaultHours: string; startDate: string; isActive: boolean };
  today: string;
}) {
  const [state, action] = useActionState(saveEmployeeAction, undefined);
  const e = employee;
  const [payType, setPayType] = useState(v(state, "payType", e?.payType ?? "SALARY"));
  const field = (name: string, label: string, def = "", props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="pn-label" htmlFor={name}>{label}</label>
      <input className="pn-input" id={name} name={name} defaultValue={v(state, name, def)} {...props} />
    </div>
  );
  return (
    <form action={action} className="pn-card grid gap-5 p-6 md:grid-cols-2">
      {e && <input type="hidden" name="id" value={e.id} />}
      <div className="md:col-span-2"><FormMessage state={state} /></div>
      {field("firstName", "First name", e?.firstName, { required: true, maxLength: 60 })}
      {field("lastName", "Last name", e?.lastName, { required: true, maxLength: 60 })}
      {field("jobTitle", "Job title (optional)", e?.jobTitle, { maxLength: 80 })}
      {field("startDate", "Start date", e?.startDate ?? today, { type: "date", required: true })}
      {field("email", "Email (optional)", e?.email, { type: "email", maxLength: 200 })}
      {field("phone", "Phone (optional)", e?.phone, { maxLength: 40 })}
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="address">Address (optional)</label>
        <textarea className="pn-input" id="address" name="address" rows={2} defaultValue={v(state, "address", e?.address)} />
      </div>
      <fieldset className="md:col-span-2 grid gap-4 md:grid-cols-3">
        <legend className="pn-label">Pay</legend>
        <div className="flex items-center gap-5 md:col-span-3">
          {[["SALARY", "Salary"], ["HOURLY", "Hourly"]].map(([val, label]) => (
            <label key={val} className="flex items-center gap-2"><input type="radio" name="payType" value={val} checked={payType === val} onChange={() => setPayType(val)} /> {label}</label>
          ))}
        </div>
        {field("payRate", payType === "SALARY" ? "Yearly salary" : "Hourly rate", e?.payRate, { inputMode: "decimal", required: true, placeholder: payType === "SALARY" ? "52,000.00" : "25.00" })}
        {payType === "HOURLY" && field("defaultHours", "Usual hours per pay period (optional)", e?.defaultHours, { inputMode: "decimal", placeholder: "80" })}
      </fieldset>
      {e && (
        <label className="flex items-center gap-2 md:col-span-2"><input type="checkbox" name="isActive" value="1" defaultChecked={e.isActive} /> Active (paid in pay runs)</label>
      )}
      <div className="md:col-span-2"><SubmitButton>{e ? "Save employee" : "Add employee"}</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------- taxes and deductions

export function ItemForm({ kinds, item }: { kinds: { value: string; label: string }[]; item?: { id: string; name: string; kind: string; rate: string; cap: string; isActive: boolean } }) {
  const [state, action] = useActionState(saveItemAction, undefined);
  return (
    <form action={action} className="pn-card grid gap-4 p-6 md:grid-cols-[2fr_2fr_1fr_1.4fr_auto] md:items-end">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="md:col-span-5"><FormMessage state={state} /></div>
      <div>
        <label className="pn-label" htmlFor="name">Name</label>
        <input className="pn-input" id="name" name="name" required maxLength={80} defaultValue={v(state, "name", item?.name)} placeholder="Income tax withholding" />
      </div>
      <div>
        <label className="pn-label" htmlFor="kind">Kind</label>
        <select className="pn-input" id="kind" name="kind" defaultValue={v(state, "kind", item?.kind ?? "EMPLOYEE_TAX")}>
          {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
      </div>
      <div>
        <label className="pn-label" htmlFor="rate">Rate %</label>
        <input className="pn-input text-right" id="rate" name="rate" inputMode="decimal" required defaultValue={v(state, "rate", item?.rate)} placeholder="6.2" />
      </div>
      <div>
        <label className="pn-label" htmlFor="annualWageCap">Yearly wage cap <span className="font-normal text-muted">(optional)</span></label>
        <input className="pn-input text-right" id="annualWageCap" name="annualWageCap" inputMode="decimal" defaultValue={v(state, "annualWageCap", item?.cap)} placeholder="None" />
      </div>
      <div className="flex items-center gap-4">
        {item && <label className="flex items-center gap-2"><input type="checkbox" name="isActive" value="1" defaultChecked={item.isActive} /> Active</label>}
        <SubmitButton>{item ? "Save" : "Add"}</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- paying liabilities

export function LiabilityForm({ payFrom, owed, today }: { payFrom: Opt[]; owed: string; today: string }) {
  const [state, action] = useActionState(payLiabilitiesAction, undefined);
  return (
    <form action={action} className="pn-card grid gap-4 p-6 md:grid-cols-4 md:items-end">
      <div className="md:col-span-4"><FormMessage state={state} /></div>
      <div>
        <label className="pn-label" htmlFor="payee">Paid to</label>
        <input className="pn-input" id="payee" name="payee" maxLength={100} defaultValue={v(state, "payee")} placeholder="Tax office" />
      </div>
      <div>
        <label className="pn-label" htmlFor="amount">Amount</label>
        <input className="pn-input text-right" id="amount" name="amount" inputMode="decimal" required defaultValue={v(state, "amount", owed)} />
      </div>
      <div>
        <label className="pn-label" htmlFor="date">Date</label>
        <input className="pn-input" type="date" id="date" name="date" required defaultValue={v(state, "date", today)} />
      </div>
      <div>
        <label className="pn-label" htmlFor="payFromAccountId">Paid from</label>
        <select className="pn-input" id="payFromAccountId" name="payFromAccountId" defaultValue={v(state, "payFromAccountId")}>
          {payFrom.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </div>
      <div className="md:col-span-3">
        <label className="pn-label" htmlFor="memo">Memo <span className="font-normal text-muted">(optional)</span></label>
        <input className="pn-input" id="memo" name="memo" maxLength={200} defaultValue={v(state, "memo")} placeholder="November withholding" />
      </div>
      <div><SubmitButton>Record payment</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------- pay run

type Emp = { id: string; name: string; payType: string; rate: string; defaultHours: string };

export function PayRunForm({ employees, payFrom, defaults }: { employees: Emp[]; payFrom: Opt[]; defaults: { periodStart: string; periodEnd: string; payDate: string; payFromAccountId: string } }) {
  const [state, action] = useActionState<PreviewState, FormData>(payRunAction, undefined);
  const [periodStart, setStart] = useState(defaults.periodStart);
  const [periodEnd, setEnd] = useState(defaults.periodEnd);
  const [payDate, setPayDate] = useState(defaults.payDate);
  const [payFromAccountId, setPayFrom] = useState(defaults.payFromAccountId);
  const [lines, setLines] = useState(employees.map((e) => ({ employeeId: e.id, include: true, hours: e.defaultHours })));
  const payload = JSON.stringify({ periodStart, periodEnd, payDate, payFromAccountId, lines });
  // A preview only counts while the form still matches what was previewed.
  const preview = state?.preview && state.previewedFor === payload ? state.preview : null;
  const setLine = (id: string, patch: Partial<(typeof lines)[number]>) => setLines((ls) => ls.map((l) => (l.employeeId === id ? { ...l, ...patch } : l)));
  // No state change here: a re-render before submit would reset the hidden field.
  const setOp = (e: React.MouseEvent<HTMLButtonElement>, op: string) => {
    (e.currentTarget.form!.elements.namedItem("op") as HTMLInputElement).value = op;
  };
  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="op" defaultValue="" />
      <input type="hidden" name="payload" value={payload} />
      <FormMessage state={state} />
      <section className="pn-card grid gap-5 p-6 md:grid-cols-4">
        <div>
          <label className="pn-label" htmlFor="periodStart">Period start</label>
          <input className="pn-input" type="date" id="periodStart" value={periodStart} onChange={(e) => setStart(e.target.value)} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="periodEnd">Period end</label>
          <input className="pn-input" type="date" id="periodEnd" value={periodEnd} onChange={(e) => setEnd(e.target.value)} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="payDate">Pay date</label>
          <input className="pn-input" type="date" id="payDate" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="payFrom">Pay from</label>
          <select className="pn-input" id="payFrom" value={payFromAccountId} onChange={(e) => setPayFrom(e.target.value)}>
            {payFrom.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
      </section>
      <section className="pn-card overflow-x-auto">
        <table className="pn-table min-w-[720px]">
          <thead><tr><th className="w-10" /><th>Employee</th><th>Pay</th><th className="w-[140px] pn-num">Hours</th>{preview && <><th className="pn-num">Gross</th><th className="pn-num">Taxes</th><th className="pn-num">Deductions</th><th className="pn-num">Net pay</th></>}</tr></thead>
          <tbody>
            {employees.map((e) => {
              const l = lines.find((x) => x.employeeId === e.id)!;
              const row = preview?.rows.find((r) => r.employeeId === e.id);
              return (
                <tr key={e.id} className={l.include ? "" : "opacity-50"}>
                  <td><input type="checkbox" aria-label={`Pay ${e.name}`} checked={l.include} onChange={(ev) => setLine(e.id, { include: ev.target.checked })} /></td>
                  <td className="font-medium">{e.name}</td>
                  <td className="text-muted">{e.rate}</td>
                  <td className="py-2 pn-num">
                    {e.payType === "HOURLY"
                      ? <input className="pn-input text-right" aria-label={`Hours for ${e.name}`} inputMode="decimal" value={l.hours} onChange={(ev) => setLine(e.id, { hours: ev.target.value })} placeholder="0" />
                      : <span className="text-muted">Salary</span>}
                  </td>
                  {preview && <><td className="pn-num">{row?.gross ?? "–"}</td><td className="pn-num">{row?.taxes ?? "–"}</td><td className="pn-num">{row?.deductions ?? "–"}</td><td className="pn-num font-semibold">{row?.net ?? "–"}</td></>}
                </tr>
              );
            })}
          </tbody>
          {preview && (
            <tfoot><tr><td /><td colSpan={3}>Total</td><td className="pn-num">{preview.totals.gross}</td><td className="pn-num">{preview.totals.taxes}</td><td className="pn-num">{preview.totals.deductions}</td><td className="pn-num">{preview.totals.net}</td></tr></tfoot>
          )}
        </table>
      </section>
      {preview && (
        <p className="text-muted">
          Employer taxes <strong className="text-ink">{preview.totals.employer}</strong> · total cost to the company <strong className="text-ink">{preview.totals.cost}</strong>.
          Net pay comes out of the bank; taxes and deductions go to payroll liabilities until you pay them.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton className="pn-btn pn-btn-secondary" pendingText="Working…" onClick={(e) => setOp(e, "preview")}>Preview</SubmitButton>
        <SubmitButton disabled={!preview} pendingText="Running…" onClick={(e) => setOp(e, "run")}>Run payroll</SubmitButton>
        {!preview && <span className="text-[13px] text-muted">Preview first to check the figures.</span>}
      </div>
    </form>
  );
}
