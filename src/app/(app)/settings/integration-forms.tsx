"use client";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { createHookAction, createKeyAction, hookOpAction, revokeKeyAction, type HookState, type KeyState } from "./integration-actions";

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input className="pn-input font-mono text-[13px]" readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="pn-btn pn-btn-secondary" onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

export function CreateKeyForm() {
  const [state, action] = useActionState<KeyState, FormData>(createKeyAction, undefined);
  return (
    <form action={action} className="pn-card grid gap-4 p-6 md:grid-cols-[2fr_1.4fr_auto] md:items-end">
      <div className="md:col-span-3"><FormMessage state={state} /></div>
      {state?.key && <div className="md:col-span-3"><CopyField value={state.key} label="New API key" /></div>}
      <div>
        <label className="pn-label" htmlFor="keyName">Name</label>
        <input className="pn-input" id="keyName" name="name" required maxLength={60} placeholder="Online shop" />
      </div>
      <div>
        <label className="pn-label" htmlFor="scope">Access</label>
        <select className="pn-input" id="scope" name="scope" defaultValue="READ">
          <option value="READ">Read only</option>
          <option value="WRITE">Read and write</option>
        </select>
      </div>
      <div><SubmitButton pendingText="Creating…">Create key</SubmitButton></div>
    </form>
  );
}

export function RevokeKey({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(revokeKeyAction, undefined);
  return (
    <form action={action} className="inline" onSubmit={(e) => { if (!confirm(`Revoke "${name}"? Apps using it stop working at once.`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="pn-btn pn-btn-danger pn-btn-sm" pendingText="…">Revoke</SubmitButton>
      {state?.error && <span className="ml-2 text-danger">{state.error}</span>}
    </form>
  );
}

export function CreateHookForm({ groups }: { groups: { label: string; events: string[] }[] }) {
  const [state, action] = useActionState<HookState, FormData>(createHookAction, undefined);
  return (
    <form action={action} className="pn-card grid gap-5 p-6">
      <FormMessage state={state} />
      <div>
        <label className="pn-label" htmlFor="url">Endpoint address</label>
        <input className="pn-input" id="url" name="url" type="url" required placeholder="https://example.com/hooks/paynora" />
      </div>
      <fieldset>
        <legend className="pn-label">Events</legend>
        <label className="mb-3 flex items-center gap-2"><input type="checkbox" name="events" value="*" /> Everything (every change in the audit log)</label>
        <div className="grid gap-4 md:grid-cols-3">
          {groups.map((g) => (
            <div key={g.label}>
              <p className="mb-1 text-[13px] font-semibold text-muted">{g.label}</p>
              {g.events.map((e) => <label key={e} className="flex items-center gap-2 font-mono text-[13px]"><input type="checkbox" name="events" value={e} /> {e}</label>)}
            </div>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="pn-label" htmlFor="custom">Other events <span className="font-normal text-muted">(optional, separated by commas)</span></label>
        <input className="pn-input font-mono" id="custom" name="custom" placeholder="item.create, taxrate.create" />
      </div>
      <div><SubmitButton pendingText="Adding…">Add webhook</SubmitButton></div>
    </form>
  );
}

export function HookButton({ id, op, label, deliveryId, danger, confirmText }: { id: string; op: string; label: string; deliveryId?: string; danger?: boolean; confirmText?: string }) {
  const [state, action] = useActionState<FormState, FormData>(hookOpAction, undefined);
  return (
    <form action={action} className="inline-flex items-center gap-2" onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      {deliveryId && <input type="hidden" name="deliveryId" value={deliveryId} />}
      <SubmitButton className={`pn-btn ${danger ? "pn-btn-danger" : "pn-btn-secondary"} pn-btn-sm`} pendingText="…">{label}</SubmitButton>
      {state?.error && <span role="alert" className="text-[13px] text-danger">{state.error}</span>}
      {state?.ok && <span role="status" className="text-[13px] text-success">{state.ok}</span>}
    </form>
  );
}

export function SecretField({ secret }: { secret: string }) {
  const [shown, setShown] = useState(false);
  return shown ? <CopyField value={secret} label="Signing secret" /> : <button type="button" className="pn-btn pn-btn-secondary pn-btn-sm" onClick={() => setShown(true)}>Show signing secret</button>;
}
