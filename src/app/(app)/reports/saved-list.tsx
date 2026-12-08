"use client";
import { useActionState } from "react";
import { deleteSavedReportAction } from "./actions";

export function DeleteSaved({ id, name }: { id: string; name: string }) {
  const [, action, pending] = useActionState(deleteSavedReportAction, undefined);
  return (
    <form action={action} onSubmit={(e) => { if (!confirm(`Delete the saved report "${name}"?`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="pn-btn pn-btn-ghost pn-btn-sm" disabled={pending} aria-label={`Delete ${name}`}>Delete</button>
    </form>
  );
}
