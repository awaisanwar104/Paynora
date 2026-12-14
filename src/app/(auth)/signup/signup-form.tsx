"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { signupAction } from "../actions";

export function SignupForm({ email }: { email?: string }) {
  const [state, action] = useActionState(signupAction, undefined);
  return (
    <form action={action} className="mt-8 grid gap-4">
      <FormMessage state={state} />
      <div>
        <label className="pn-label" htmlFor="name">Your name</label>
        <input className="pn-input" id="name" name="name" defaultValue={state?.values?.name} autoComplete="name" required autoFocus />
      </div>
      <div>
        <label className="pn-label" htmlFor="email">Work email</label>
        <input className="pn-input" id="email" name="email" type="email" defaultValue={state?.values?.email ?? email} autoComplete="email" required />
      </div>
      <div>
        <label className="pn-label" htmlFor="password">Password</label>
        <input className="pn-input" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
        <p className="pn-hint">At least 10 characters, with a letter and a number.</p>
      </div>
      <SubmitButton className="pn-btn pn-btn-primary w-full mt-2" pendingText="Creating account…">Create account</SubmitButton>
    </form>
  );
}
