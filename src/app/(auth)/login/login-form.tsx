"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { loginAction } from "../actions";

export function LoginForm() {
  const [state, action] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="mt-8 grid gap-4">
      <FormMessage state={state} />
      <div>
        <label className="pn-label" htmlFor="email">Email</label>
        <input className="pn-input" id="email" name="email" type="email" defaultValue={state?.values?.email} autoComplete="email" required autoFocus />
      </div>
      <div>
        <div className="flex items-baseline justify-between"><label className="pn-label" htmlFor="password">Password</label><a href="/forgot-password" className="text-[13px] font-semibold text-brand-text hover:underline">Forgot password?</a></div>
        <input className="pn-input" id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <SubmitButton className="pn-btn pn-btn-primary w-full mt-2" pendingText="Logging in…">Log in</SubmitButton>
    </form>
  );
}
