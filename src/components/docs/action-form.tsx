"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

/** A small form with hidden fields, optional visible fields, and one button. */
export function ActionForm({
  action, hidden = {}, button, pending = "Working…", confirmText, className = "pn-btn pn-btn-secondary", children, inline,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>; hidden?: Record<string, string>; button: string; pending?: string;
  confirmText?: string; className?: string; children?: React.ReactNode; inline?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={inline ? "inline-flex flex-wrap items-end gap-2" : "grid gap-3"} onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div><SubmitButton className={className} pendingText={pending}>{button}</SubmitButton></div>
      {!inline && <FormMessage state={state} />}
      {inline && state?.error && <p role="alert" className="w-full text-[13px] text-danger">{state.error}</p>}
      {inline && state?.ok && <p role="status" className="w-full text-[13px] text-success">{state.ok}</p>}
    </form>
  );
}
