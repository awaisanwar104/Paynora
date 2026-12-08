"use client";
import { useActionState, useRef } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import type { CategoryOption } from "@/lib/banking/options";
import { CategorySelect } from "@/components/banking/category-select";
import { attachReceiptAction, deleteReceiptAction, receiptToExpenseAction, uploadReceiptAction } from "../actions";

export function UploadForm({ today }: { today: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(async (s: FormState, f: FormData) => {
    const r = await uploadReceiptAction(s, f);
    if (r?.ok) ref.current?.reset();
    return r;
  }, undefined);
  return (
    <form ref={ref} action={action} className="pn-card grid gap-4 p-6 md:grid-cols-[1.4fr_1fr_160px_140px] md:items-end">
      <div className="md:col-span-4"><FormMessage state={state} /></div>
      <div>
        <label className="pn-label" htmlFor="file">Receipt</label>
        <input className="pn-input" type="file" id="file" name="file" required accept="image/jpeg,image/png,image/webp,image/heic,image/gif,application/pdf" capture="environment" />
        <p className="pn-hint">A photo or PDF, up to 5 MB.</p>
      </div>
      <div>
        <label className="pn-label" htmlFor="vendorName">From <span className="font-normal text-muted">(optional)</span></label>
        <input className="pn-input" id="vendorName" name="vendorName" placeholder="Shop or supplier" />
        <p className="pn-hint">&nbsp;</p>
      </div>
      <div>
        <label className="pn-label" htmlFor="rdate">Date</label>
        <input className="pn-input" type="date" id="rdate" name="date" defaultValue={today} />
        <p className="pn-hint">&nbsp;</p>
      </div>
      <div>
        <label className="pn-label" htmlFor="ramount">Amount</label>
        <input className="pn-input text-right" id="ramount" name="amount" inputMode="decimal" placeholder="0.00" />
        <p className="pn-hint">&nbsp;</p>
      </div>
      <div className="md:col-span-4"><SubmitButton pendingText="Uploading…">Upload receipt</SubmitButton></div>
    </form>
  );
}

export function ToExpenseForm({ id, date, amount, vendors, categories, payFrom }: {
  id: string; date: string; amount: string; vendors: { id: string; displayName: string }[]; categories: CategoryOption[]; payFrom: { id: string; label: string }[];
}) {
  const [state, action] = useActionState(receiptToExpenseAction, undefined);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-3">
        <input className="pn-input" type="date" name="date" defaultValue={date} aria-label="Date" required />
        <input className="pn-input text-right" name="amount" defaultValue={amount} placeholder="Amount" aria-label="Amount" inputMode="decimal" required />
      </div>
      <select className="pn-input" name="vendorId" aria-label="Vendor" defaultValue="">
        <option value="">No vendor</option>
        {vendors.map((v) => <option key={v.id} value={v.id}>{v.displayName}</option>)}
      </select>
      <CategorySelect options={categories} name="categoryAccountId" aria-label="Category" required />
      <select className="pn-input" name="paymentAccountId" aria-label="Paid from">
        {payFrom.map((a) => <option key={a.id} value={a.id}>Paid from {a.label}</option>)}
      </select>
      <SubmitButton pendingText="Saving…">Create expense</SubmitButton>
    </form>
  );
}

export function AttachForm({ id, current, lines }: { id: string; current: string; lines: { id: string; label: string }[] }) {
  const [state, action] = useActionState(attachReceiptAction, undefined);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <select className="pn-input" name="bankTransactionId" defaultValue={current} aria-label="Bank line">
        <option value="">Not attached to a bank line</option>
        {lines.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select>
      <div className="flex items-center gap-2">
        <SubmitButton className="pn-btn pn-btn-secondary pn-btn-sm" pendingText="Saving…">Save</SubmitButton>
        {state?.ok && <span className="text-[12px] text-success">{state.ok}</span>}
        {state?.error && <span className="text-[12px] text-danger">{state.error}</span>}
      </div>
    </form>
  );
}

export function DeleteReceipt({ id }: { id: string }) {
  const [state, action] = useActionState(deleteReceiptAction, undefined);
  return (
    <form action={action} onSubmit={(e) => { if (!confirm("Delete this receipt?")) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="pn-btn pn-btn-ghost pn-btn-sm text-danger">Delete</button>
      {state?.error && <span className="text-[12px] text-danger">{state.error}</span>}
    </form>
  );
}
