"use client";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { ACCOUNT_TYPES } from "@/lib/ledger/account-types";

type Acct = { id: string; code: string; name: string; type: string; detailType: string; description: string | null; parentId: string | null };

export function AccountForm({
  action,
  account,
  parents,
  submitLabel,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  account?: Acct;
  parents: { id: string; code: string; name: string; type: string }[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [type, setType] = useState(account?.type ?? "EXPENSE");
  const details = ACCOUNT_TYPES.find((t) => t.value === type)!.details;
  return (
    <form action={formAction} className="grid gap-5">
      <FormMessage state={state} />
      {account && <input type="hidden" name="id" value={account.id} />}
      <div className="grid gap-5 sm:grid-cols-[140px_1fr]">
        <div>
          <label className="pn-label" htmlFor="code">Code</label>
          <input className="pn-input font-mono" id="code" name="code" required defaultValue={state?.values?.code ?? account?.code} placeholder="6650" />
        </div>
        <div>
          <label className="pn-label" htmlFor="name">Name</label>
          <input className="pn-input" id="name" name="name" required defaultValue={state?.values?.name ?? account?.name} placeholder="e.g. Cloud hosting" />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="pn-label" htmlFor="type">Type</label>
          <select className="pn-input" id="type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
            {ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label} ({t.codeRange})</option>)}
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="detailType">Detail type</label>
          <select className="pn-input" id="detailType" name="detailType" key={type} defaultValue={state?.values?.type === type ? state.values.detailType : account?.type === type ? account.detailType : details[0]}>
            {details.map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="pn-label" htmlFor="parentId">Sub-account of <span className="font-normal text-muted">(optional)</span></label>
        <select className="pn-input" id="parentId" name="parentId" defaultValue={state?.values?.parentId ?? account?.parentId ?? ""} key={"p" + type}>
          <option value="">None (top level)</option>
          {parents.filter((p) => p.type === type && p.id !== account?.id).map((p) => (
            <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="pn-label" htmlFor="description">Description <span className="font-normal text-muted">(optional)</span></label>
        <textarea className="pn-input" id="description" name="description" rows={2} defaultValue={state?.values?.description ?? account?.description ?? ""} />
      </div>
      <div><SubmitButton>{submitLabel}</SubmitButton></div>
    </form>
  );
}
