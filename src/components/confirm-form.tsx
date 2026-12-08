"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

/** A small card with one dangerous button that asks before it acts. */
export function ConfirmForm({ id, action, title, text, button, confirmText }: { id: string; action: (s: FormState, f: FormData) => Promise<FormState>; title: string; text: string; button: string; confirmText: string }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="pn-card grid gap-3 p-6" onSubmit={(e) => { if (!confirm(confirmText)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <h2 className="text-[16px] leading-[24px]">{title}</h2>
      <p className="text-[13px] text-muted">{text}</p>
      <FormMessage state={state} />
      <div><SubmitButton className="pn-btn pn-btn-danger" pendingText="Working…">{button}</SubmitButton></div>
    </form>
  );
}
