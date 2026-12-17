"use client";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/form";
import { bulkAction } from "./actions";

/** Ticks every item's checkbox (they belong to the bulk form by their form="bulk" attribute). */
export function SelectAll() {
  return (
    <input type="checkbox" aria-label="Select all items" onChange={(e) => {
      document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk"]').forEach((c) => { c.checked = e.target.checked; });
    }} />
  );
}

export function BulkBar({ channels }: { channels: { id: string; name: string }[] }) {
  const [state, action] = useActionState(bulkAction, undefined);
  const [op, setOp] = useState("");
  return (
    <form id="bulk" action={action} className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface p-3" aria-label="Change ticked items">
      <div>
        <label className="pn-label" htmlFor="bulk-op">With ticked items</label>
        <select id="bulk-op" name="op" className="pn-input" value={op} onChange={(e) => setOp(e.target.value)}>
          <option value="">Choose…</option>
          {channels.length > 0 && <option value="list">List on a channel</option>}
          {channels.length > 0 && <option value="unlist">Take off a channel</option>}
          <option value="price">Set sale price</option>
          <option value="location">Move to a location</option>
          <option value="archive">Archive</option>
          <option value="restore">Restore from archive</option>
        </select>
      </div>
      {(op === "list" || op === "unlist") && (
        <div><label className="pn-label" htmlFor="bulk-ch">Channel</label>
          <select id="bulk-ch" name="channelId" className="pn-input">{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      )}
      {op === "price" && <div><label className="pn-label" htmlFor="bulk-price">Price</label><input id="bulk-price" name="price" className="pn-input w-32" inputMode="decimal" required /></div>}
      {op === "location" && <div><label className="pn-label" htmlFor="bulk-loc">Location</label><input id="bulk-loc" name="location" className="pn-input w-48" placeholder="e.g. Shelf B3" /></div>}
      <SubmitButton className="pn-btn pn-btn-secondary" pendingText="Updating…">Apply to ticked</SubmitButton>
      {state?.error && <p role="alert" className="w-full text-[13px] text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="w-full text-[13px] text-success">{state.ok}</p>}
    </form>
  );
}
