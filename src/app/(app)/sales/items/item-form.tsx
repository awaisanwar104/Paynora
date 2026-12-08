"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

type Acct = { id: string; code: string; name: string };
export type ItemValues = {
  id: string; name: string; sku: string | null; type: string; description: string | null;
  salesPrice: string; incomeAccountId: string; purchaseCost: string; expenseAccountId: string | null; taxable: boolean; isActive: boolean;
};

export function ItemForm({ action, item, income, expense, submitLabel }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  item?: ItemValues; income: Acct[]; expense: Acct[]; submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = (k: keyof ItemValues, d = "") => state?.values?.[k] ?? (item?.[k] == null ? d : String(item[k]));
  const defaultIncome = income.find((a) => a.name === "Services") ?? income[0];
  return (
    <form action={formAction} className="grid gap-5">
      <FormMessage state={state} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid gap-5 sm:grid-cols-[1fr_180px]">
        <div>
          <label className="pn-label" htmlFor="name">Name</label>
          <input className="pn-input" id="name" name="name" required defaultValue={v("name")} placeholder="e.g. Design consultation" />
        </div>
        <div>
          <label className="pn-label" htmlFor="type">Type</label>
          <select className="pn-input" id="type" name="type" defaultValue={v("type", "SERVICE")}>
            <option value="SERVICE">Service</option>
            <option value="NON_INVENTORY">Product (not tracked)</option>
          </select>
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
        <div>
          <label className="pn-label" htmlFor="sku">SKU <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="sku" name="sku" defaultValue={v("sku")} />
        </div>
        <div>
          <label className="pn-label" htmlFor="description">Description on invoices</label>
          <input className="pn-input" id="description" name="description" defaultValue={v("description")} />
        </div>
      </div>
      <fieldset className="grid gap-5 rounded-lg border border-line p-4 sm:grid-cols-[180px_1fr]">
        <legend className="px-1 text-[13px] font-semibold">Sales</legend>
        <div>
          <label className="pn-label" htmlFor="salesPrice">Price</label>
          <input className="pn-input text-right" id="salesPrice" name="salesPrice" inputMode="decimal" defaultValue={v("salesPrice")} placeholder="0.00" />
        </div>
        <div>
          <label className="pn-label" htmlFor="incomeAccountId">Income account</label>
          <select className="pn-input" id="incomeAccountId" name="incomeAccountId" defaultValue={v("incomeAccountId", defaultIncome?.id)}>
            {income.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" name="taxable" value="1" defaultChecked={state?.values ? state.values.taxable === "1" : item ? item.taxable : true} /> Charge sales tax on this by default
        </label>
      </fieldset>
      <fieldset className="grid gap-5 rounded-lg border border-line p-4 sm:grid-cols-[180px_1fr]">
        <legend className="px-1 text-[13px] font-semibold">Purchasing <span className="font-normal text-muted">(optional)</span></legend>
        <div>
          <label className="pn-label" htmlFor="purchaseCost">Cost</label>
          <input className="pn-input text-right" id="purchaseCost" name="purchaseCost" inputMode="decimal" defaultValue={v("purchaseCost")} placeholder="0.00" />
        </div>
        <div>
          <label className="pn-label" htmlFor="expenseAccountId">Expense account</label>
          <select className="pn-input" id="expenseAccountId" name="expenseAccountId" defaultValue={v("expenseAccountId")}>
            <option value="">None</option>
            {expense.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
          </select>
        </div>
      </fieldset>
      {item && <label className="flex items-center gap-2"><input type="checkbox" name="isActive" value="1" defaultChecked={item.isActive} /> Active</label>}
      <div><SubmitButton>{submitLabel}</SubmitButton></div>
    </form>
  );
}
