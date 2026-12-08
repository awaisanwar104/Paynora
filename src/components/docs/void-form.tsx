"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

/** Void a document: asks for confirmation, then posts a reversing journal entry. */
export function VoidForm({ id, action, what, note }: { id: string; action: (s: FormState, f: FormData) => Promise<FormState>; what: string; note?: string }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className="pn-card grid gap-3 p-6"
      onSubmit={(e) => {
        if (!confirm(`Void this ${what}? Paynora posts a reversing entry; the original stays in your history.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <h2 className="text-[16px] leading-[24px]">Void this {what}</h2>
      <p className="text-[13px] text-muted">{note ?? "Voiding cancels it in your books with a reversing entry. Nothing is deleted."}</p>
      <FormMessage state={state} />
      <div><SubmitButton className="pn-btn pn-btn-danger" pendingText="Voiding…">Void {what}</SubmitButton></div>
    </form>
  );
}
