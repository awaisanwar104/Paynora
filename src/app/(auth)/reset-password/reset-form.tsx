"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { resetPasswordAction } from "../actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="mt-8 grid gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <div><label className="pn-label" htmlFor="password">New password</label><input className="pn-input" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required autoFocus /></div>
      <div><label className="pn-label" htmlFor="confirm">Type it again</label><input className="pn-input" id="confirm" name="confirm" type="password" autoComplete="new-password" required /></div>
      <p className="text-[13px] text-muted">At least 10 characters, with a letter and a number.</p>
      <SubmitButton className="pn-btn pn-btn-primary w-full" pendingText="Saving…">Save new password</SubmitButton>
    </form>
  );
}
