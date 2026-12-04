"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { setAccountActiveAction } from "../actions";

export function ActiveToggle({ id, active }: { id: string; active: boolean }) {
  const [state, action] = useActionState(setAccountActiveAction, undefined);
  return (
    <form action={action} className="pn-card grid gap-3 p-6">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={String(!active)} />
      <h2 className="text-[16px] leading-[24px]">{active ? "Make inactive" : "Reactivate"}</h2>
      <p className="text-muted text-[13px]">
        {active
          ? "Inactive accounts are hidden from pickers but keep their history. Only accounts with a zero balance can be made inactive."
          : "Show this account in pickers again."}
      </p>
      <FormMessage state={state} />
      <div>
        <SubmitButton className={active ? "pn-btn pn-btn-danger" : "pn-btn pn-btn-secondary"}>
          {active ? "Make inactive" : "Reactivate"}
        </SubmitButton>
      </div>
    </form>
  );
}
