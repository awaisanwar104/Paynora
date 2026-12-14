"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { forgotPasswordAction } from "../actions";

export function ForgotForm() {
  const [state, action] = useActionState(forgotPasswordAction, undefined);
  return (
    <form action={action} className="mt-8 grid gap-4">
      <FormMessage state={state} />
      <div><label className="pn-label" htmlFor="email">Email</label><input className="pn-input" id="email" name="email" type="email" defaultValue={state?.values?.email} autoComplete="email" required autoFocus /></div>
      <SubmitButton className="pn-btn pn-btn-primary w-full mt-2" pendingText="Sending…">Send reset link</SubmitButton>
    </form>
  );
}
