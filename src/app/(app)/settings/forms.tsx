"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { CURRENCIES } from "@/lib/money";
import { MONTHS } from "@/lib/dates";
import { inviteAction, lockDateAction, removeAction, resetLinkAction, revokeAction, roleAction, updateCompanyAction } from "./actions";

type Company = { name: string; legalName: string | null; taxId: string | null; currency: string; fiscalYearStartMonth: number };

export function CompanyForm({ company, disabled }: { company: Company; disabled: boolean }) {
  const [state, action] = useActionState(updateCompanyAction, undefined);
  return (
    <form action={action} className="grid gap-5">
      <FormMessage state={state} />
      <fieldset disabled={disabled} className="grid gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div><label className="pn-label" htmlFor="name">Company name</label><input className="pn-input" id="name" name="name" defaultValue={state?.values?.name ?? company.name} required /></div>
          <div><label className="pn-label" htmlFor="legalName">Legal name</label><input className="pn-input" id="legalName" name="legalName" defaultValue={state?.values?.legalName ?? company.legalName ?? ""} /></div>
          <div><label className="pn-label" htmlFor="taxId">Tax ID</label><input className="pn-input" id="taxId" name="taxId" defaultValue={state?.values?.taxId ?? company.taxId ?? ""} /></div>
          <div>
            <label className="pn-label" htmlFor="currency">Home currency</label>
            <select className="pn-input" id="currency" name="currency" key={state?.values?.currency} defaultValue={state?.values?.currency ?? company.currency}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div>
            <label className="pn-label" htmlFor="fy">Fiscal year starts in</label>
            <select className="pn-input" id="fy" name="fiscalYearStartMonth" defaultValue={company.fiscalYearStartMonth}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
        </div>
        {!disabled && <div><SubmitButton>Save settings</SubmitButton></div>}
      </fieldset>
    </form>
  );
}

export function LockDateForm({ lockDate }: { lockDate: string | null }) {
  const [state, action] = useActionState(lockDateAction, undefined);
  return (
    <form action={action} className="grid gap-4">
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="pn-label" htmlFor="lockDate">Close the books through</label>
          <input className="pn-input" type="date" id="lockDate" name="lockDate" defaultValue={lockDate ?? ""} />
        </div>
        <SubmitButton>Save lock date</SubmitButton>
        {lockDate && <button name="clear" value="1" className="pn-btn pn-btn-danger">Unlock</button>}
      </div>
    </form>
  );
}

export function InviteForm({ roles }: { roles: { value: string; label: string }[] }) {
  const [state, action] = useActionState(inviteAction, undefined);
  return (
    <form action={action} className="grid gap-4">
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-1"><label className="pn-label" htmlFor="email">Email</label><input className="pn-input" id="email" name="email" type="email" defaultValue={state?.values?.email} required placeholder="name@company.com" /></div>
        <div>
          <label className="pn-label" htmlFor="role">Role</label>
          <select className="pn-input" id="role" name="role" key={state?.values?.role} defaultValue={state?.values?.role ?? "STANDARD"}>{roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
        </div>
        <SubmitButton>Send invite</SubmitButton>
      </div>
    </form>
  );
}

function useRowAction(fn: (s: FormState, f: FormData) => Promise<FormState>) {
  return useActionState(fn, undefined);
}

export function MemberRow({ id, roles, role, canEdit, isSelf }: { id: string; roles: { value: string; label: string }[]; role: string; canEdit: boolean; isSelf: boolean }) {
  const [rState, rAction] = useRowAction(roleAction);
  const [xState, xAction] = useRowAction(removeAction);
  const [kState, kAction] = useRowAction(resetLinkAction);
  if (!canEdit) return <span>{roles.find((r) => r.value === role)?.label ?? role}</span>;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <form action={rAction} className="flex items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <select aria-label="Role" name="role" defaultValue={role} className="pn-input h-8 w-[150px]">
            {roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <SubmitButton className="pn-btn pn-btn-secondary pn-btn-sm">Update</SubmitButton>
        </form>
        <form action={xAction} onSubmit={(e) => { if (!confirm(isSelf ? "Remove yourself from this company?" : "Remove this person from the team?")) e.preventDefault(); }}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton className="pn-btn pn-btn-ghost pn-btn-sm text-danger">Remove</SubmitButton>
        </form>
        {!isSelf && (
          <form action={kAction}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton className="pn-btn pn-btn-ghost pn-btn-sm" pendingText="Making…">Password reset link</SubmitButton>
          </form>
        )}
      </div>
      <FormMessage state={kState ?? rState ?? xState} />
    </div>
  );
}

export function RevokeButton({ id }: { id: string }) {
  const [state, action] = useRowAction(revokeAction);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="pn-btn pn-btn-ghost pn-btn-sm">Cancel invite</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
