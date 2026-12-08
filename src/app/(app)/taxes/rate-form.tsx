"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { createTaxRateAction } from "./actions";

export function TaxRateForm({ accounts }: { accounts: { id: string; code: string; name: string; isDefault: boolean }[] }) {
  const [state, action] = useActionState(createTaxRateAction, undefined);
  return (
    <form action={action} className="grid gap-4">
      <FormMessage state={state} />
      <div>
        <label className="pn-label" htmlFor="name">Name</label>
        <input className="pn-input" id="name" name="name" required placeholder="e.g. California sales tax" defaultValue={state?.values?.name} key={state?.ok} />
      </div>
      <div>
        <label className="pn-label" htmlFor="rate">Rate (%)</label>
        <input className="pn-input text-right" id="rate" name="rate" required inputMode="decimal" placeholder="8.25" defaultValue={state?.values?.rate} key={"r" + state?.ok} />
      </div>
      <div>
        <label className="pn-label" htmlFor="accountId">Owed into account</label>
        <select className="pn-input" id="accountId" name="accountId" defaultValue={accounts.find((a) => a.isDefault)?.id}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
        </select>
      </div>
      <div><SubmitButton>Add tax rate</SubmitButton></div>
    </form>
  );
}
