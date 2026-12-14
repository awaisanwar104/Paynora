"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { verifyLoginAction } from "../../actions";

export function VerifyForm() {
  const [state, action] = useActionState(verifyLoginAction, undefined);
  return (
    <form action={action} className="mt-8 grid gap-4">
      <FormMessage state={state} />
      <div>
        <label className="pn-label" htmlFor="code">Code</label>
        <input className="pn-input tracking-widest" id="code" name="code" autoComplete="one-time-code" inputMode="text" maxLength={20} required autoFocus />
      </div>
      <SubmitButton className="pn-btn pn-btn-primary w-full mt-2" pendingText="Checking…">Continue</SubmitButton>
    </form>
  );
}
