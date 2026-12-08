"use client";
import { useActionState, useState } from "react";
import { saveReportAction } from "../actions";

export function SaveReport({ kind, params, title }: { kind: string; params: Record<string, string>; title: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(saveReportAction, undefined);
  if (!open) return <button type="button" className="pn-btn pn-btn-secondary" onClick={() => setOpen(true)}>Save as custom report</button>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(params).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input className="pn-input w-[240px]" name="name" defaultValue={title} aria-label="Report name" autoFocus />
      <button className="pn-btn pn-btn-primary" disabled={pending}>Save</button>
      {state?.ok && <span className="text-[13px] text-success" role="status">{state.ok}</span>}
      {state?.error && <span className="text-[13px] text-danger" role="alert">{state.error}</span>}
    </form>
  );
}
