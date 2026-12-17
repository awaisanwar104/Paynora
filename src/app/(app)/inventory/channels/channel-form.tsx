"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

export interface ChannelValues { id?: string; name?: string; color?: string; feePercent?: string; feeFixed?: string; deposit?: string }

const SWATCHES = ["#3B3FD8", "#E5322D", "#1877F2", "#FF9900", "#0F9D58", "#8E44AD", "#F39C12", "#2C3E50"];

export function ChannelForm({ action, values = {}, deposits, button, colorIndex = 0 }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; values?: ChannelValues; deposits: { id: string; label: string }[]; button: string; colorIndex?: number;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = (k: keyof ChannelValues, d = "") => state?.values?.[k] ?? values[k] ?? d;
  const p = values.id ?? "new";
  return (
    <form action={formAction} className="grid gap-3" data-testid={`channel-form-${values.id ? "edit" : "new"}`}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_90px_110px_120px]">
        <div><label className="pn-label" htmlFor={`${p}-name`}>Name</label><input className="pn-input" id={`${p}-name`} name="name" required maxLength={40} defaultValue={v("name")} placeholder="e.g. eBay, Facebook, Car boot" /></div>
        <div><label className="pn-label" htmlFor={`${p}-color`}>Colour</label><input className="pn-input h-[38px] p-1" id={`${p}-color`} key={colorIndex} name="color" type="color" defaultValue={v("color", SWATCHES[colorIndex % SWATCHES.length])} list={`${p}-sw`} /></div>
        <div><label className="pn-label" htmlFor={`${p}-pct`}>Fee %</label><input className="pn-input" id={`${p}-pct`} name="feePercent" inputMode="decimal" defaultValue={v("feePercent")} placeholder="0" /></div>
        <div><label className="pn-label" htmlFor={`${p}-fix`}>+ fixed fee</label><input className="pn-input" id={`${p}-fix`} name="feeFixed" inputMode="decimal" defaultValue={v("feeFixed")} placeholder="0.00" /></div>
      </div>
      <datalist id={`${p}-sw`}>{SWATCHES.map((s) => <option key={s} value={s} />)}</datalist>
      <div>
        <label className="pn-label" htmlFor={`${p}-dep`}>Sales money goes to</label>
        <select className="pn-input" id={`${p}-dep`} name="deposit" defaultValue={v("deposit")}>
          <option value="">Ask each time (first bank account)</option>
          <option value="owed">Held by the platform until paid out (an &quot;Owed by&quot; account)</option>
          {deposits.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </div>
      <div><SubmitButton>{button}</SubmitButton></div>
    </form>
  );
}
