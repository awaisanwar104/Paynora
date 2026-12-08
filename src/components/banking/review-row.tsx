"use client";
import { useActionState } from "react";
import { formatAmount } from "@/lib/money";
import type { CategoryOption } from "@/lib/banking/options";
import type { FormState } from "@/components/form";
import { CategorySelect } from "./category-select";

export type ReviewTxn = {
  id: string; date: string; description: string; amount: string; currency: string; accountId: string; accountName: string;
  payee: string; categoryAccountId: string; source: string | null; matches: { entryId: string; label: string }[];
};

const SOURCE: Record<string, string> = { rule: "From a rule", history: "Learned from your past choices", keyword: "Suggested", manual: "Picked by you" };

/** One bank line waiting for review: pick a category and add it, match it to an existing entry, or exclude it. */
export function ReviewRow({ t, options, action }: { t: ReviewTxn; options: CategoryOption[]; action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const amount = BigInt(t.amount);
  return (
    <tr className={pending ? "opacity-50" : ""}>
      <td className="w-8 align-top pt-4"><input type="checkbox" name="ids" value={t.id} form="bulk" aria-label={`Select ${t.description}`} disabled={!t.categoryAccountId} /></td>
      <td className="align-top pt-4 text-muted whitespace-nowrap">{t.date}</td>
      <td className="align-top pt-3" colSpan={4}>
        <form action={formAction} className="grid gap-2 md:grid-cols-[minmax(180px,1.2fr)_minmax(140px,.8fr)_minmax(200px,1.2fr)_120px_auto] md:items-start">
          <input type="hidden" name="id" value={t.id} />
          <input type="hidden" name="op" defaultValue="" />
          <div className="pt-1">
            <p className="font-medium leading-5">{t.description}</p>
            <p className="text-[12px] text-muted">{t.accountName}{t.source && t.categoryAccountId ? ` · ${SOURCE[t.source] ?? ""}` : ""}</p>
          </div>
          <input className="pn-input" name="payee" defaultValue={t.payee} placeholder="Payee" aria-label={`Payee for ${t.description}`} />
          <CategorySelect options={options} exclude={t.accountId} name="categoryAccountId" defaultValue={t.categoryAccountId} aria-label={`Category for ${t.description}`} />
          <p className={`pt-2 text-right font-semibold tabular-nums ${amount > 0n ? "text-success" : ""}`}>{formatAmount(amount, t.currency, { symbol: true })}</p>
          <div className="flex flex-wrap justify-end gap-1">
            <button onClick={(e) => { (e.currentTarget.form!.elements.namedItem("op") as HTMLInputElement).value = "add"; }} className="pn-btn pn-btn-primary pn-btn-sm" disabled={pending}>Add</button>
            <button onClick={(e) => { (e.currentTarget.form!.elements.namedItem("op") as HTMLInputElement).value = "exclude"; }} className="pn-btn pn-btn-ghost pn-btn-sm" disabled={pending}>Exclude</button>
          </div>
          {t.matches.length > 0 && (
            <div className="md:col-span-5 flex flex-wrap items-center gap-2 rounded-md bg-brand-soft px-3 py-2 text-[13px]">
              <span className="font-medium text-brand-text">Already in your books?</span>
              {t.matches.slice(0, 3).map((m) => (
                <button key={m.entryId} onClick={(e) => { const f = e.currentTarget.form!; (f.elements.namedItem("entryId") as HTMLInputElement).value = m.entryId; (f.elements.namedItem("op") as HTMLInputElement).value = "match"; }} className="pn-btn pn-btn-secondary pn-btn-sm" disabled={pending}>
                  Match: {m.label}
                </button>
              ))}
              <input type="hidden" name="entryId" defaultValue="" />
            </div>
          )}
          {state?.error && <p className="md:col-span-5 pn-alert pn-alert-error" role="alert">{state.error}</p>}
        </form>
      </td>
    </tr>
  );
}

export function UndoButton({ id, action }: { id: string; action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value="undo" />
      <button className="pn-btn pn-btn-ghost pn-btn-sm" disabled={pending}>Undo</button>
      {state?.error && <span className="ml-2 text-[12px] text-danger">{state.error}</span>}
    </form>
  );
}

export function BulkAdd({ action, count }: { action: (s: FormState, f: FormData) => Promise<FormState>; count: number }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form id="bulk" action={formAction} className="flex flex-wrap items-center gap-3">
      <button type="button" className="pn-btn pn-btn-secondary pn-btn-sm" onClick={() => document.querySelectorAll<HTMLInputElement>('input[form="bulk"]:not(:disabled)').forEach((c) => (c.checked = true))}>
        Select all with a category
      </button>
      <button className="pn-btn pn-btn-primary pn-btn-sm" disabled={pending || count === 0}>{pending ? "Adding…" : "Add selected"}</button>
      {state?.ok && <span className="text-[13px] text-success" role="status">{state.ok}</span>}
      {state?.error && <span className="text-[13px] text-danger" role="alert">{state.error}</span>}
    </form>
  );
}
