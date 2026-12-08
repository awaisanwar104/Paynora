"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import type { CategoryOption } from "@/lib/banking/options";
import { CategorySelect } from "@/components/banking/category-select";
import { saveRuleAction } from "../actions";

export type RuleValues = {
  id?: string; name: string; contains: string; direction: string; bankAccountId: string; amountMin: string; amountMax: string;
  categoryAccountId: string; payee: string; priority: number; autoAdd: boolean; isActive: boolean;
};

export function RuleForm({ rule, banks, options }: { rule?: RuleValues; banks: { id: string; label: string }[]; options: CategoryOption[] }) {
  const [state, action] = useActionState(saveRuleAction, undefined as FormState);
  const v = (k: keyof RuleValues) => state?.values?.[k] ?? String(rule?.[k] ?? "");
  return (
    <form action={action} className="grid gap-5">
      {rule?.id && <input type="hidden" name="id" value={rule.id} />}
      <FormMessage state={state} />
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <label className="pn-label" htmlFor="contains">When the description contains</label>
          <input className="pn-input" id="contains" name="contains" required defaultValue={v("contains")} placeholder="e.g. github" />
          <p className="pn-hint">Not case-sensitive.</p>
        </div>
        <div>
          <label className="pn-label" htmlFor="name">Rule name <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="name" name="name" defaultValue={v("name")} />
        </div>
        <div>
          <label className="pn-label" htmlFor="direction">Money</label>
          <select className="pn-input" id="direction" name="direction" defaultValue={v("direction") || "OUT"}>
            <option value="OUT">Going out</option>
            <option value="IN">Coming in</option>
            <option value="ANY">Either way</option>
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="bankAccountId">In account</label>
          <select className="pn-input" id="bankAccountId" name="bankAccountId" defaultValue={v("bankAccountId")}>
            <option value="">Any bank or card account</option>
            {banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="pn-label" htmlFor="amountMin">Amount from <span className="font-normal text-muted">(optional)</span></label>
            <input className="pn-input text-right" id="amountMin" name="amountMin" inputMode="decimal" defaultValue={v("amountMin")} />
          </div>
          <div>
            <label className="pn-label" htmlFor="amountMax">to</label>
            <input className="pn-input text-right" id="amountMax" name="amountMax" inputMode="decimal" defaultValue={v("amountMax")} />
          </div>
        </div>
        <div>
          <label className="pn-label" htmlFor="priority">Order</label>
          <input className="pn-input" id="priority" name="priority" inputMode="numeric" defaultValue={v("priority") || "100"} />
          <p className="pn-hint">Lower numbers are tried first.</p>
        </div>
      </div>
      <hr className="border-line" />
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <label className="pn-label" htmlFor="categoryAccountId">Then categorize as</label>
          <CategorySelect options={options} id="categoryAccountId" name="categoryAccountId" required defaultValue={v("categoryAccountId")} />
        </div>
        <div>
          <label className="pn-label" htmlFor="payee">and set the payee to <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="payee" name="payee" defaultValue={v("payee")} />
        </div>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" name="autoAdd" value="1" defaultChecked={state?.values ? state.values.autoAdd === "1" : rule?.autoAdd} /> Add to my books automatically, without review</label>
      {rule?.id && <label className="flex items-center gap-2"><input type="checkbox" name="isActive" value="1" defaultChecked={rule.isActive} /> Active</label>}
      <div><SubmitButton>{rule?.id ? "Save rule" : "Create rule"}</SubmitButton></div>
    </form>
  );
}
