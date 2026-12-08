"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { reverseEntryAction } from "../actions";

export function ReverseForm({ id, defaultDate }: { id: string; defaultDate: string }) {
  const [state, action] = useActionState(reverseEntryAction, undefined);
  return (
    <form
      action={action}
      className="pn-card grid gap-3 p-6"
      onSubmit={(e) => {
        if (!confirm("Post a reversing entry? The original stays in your history.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <h2 className="text-[16px] leading-[24px]">Undo this entry</h2>
      <p className="text-[13px] text-muted">
        Paynora never edits posted history. Undo posts a mirror-image entry that cancels this one, so your audit trail stays complete.
      </p>
      <div>
        <label className="pn-label" htmlFor="rev-date">Reversal date</label>
        <input className="pn-input" type="date" id="rev-date" name="date" defaultValue={defaultDate} required />
      </div>
      <FormMessage state={state} />
      <div><SubmitButton className="pn-btn pn-btn-danger" pendingText="Reversing…">Reverse entry</SubmitButton></div>
    </form>
  );
}
