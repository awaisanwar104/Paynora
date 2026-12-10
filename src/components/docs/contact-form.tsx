"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

export type ContactValues = {
  id?: string;
  displayName: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  terms: number | null;
  notes: string | null;
  currency?: string | null;
  isActive?: boolean;
};

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "JPY", "CHF", "INR", "PKR", "AED", "SAR", "SGD", "HKD", "CNY", "ZAR", "MXN", "BRL", "SEK", "NOK", "DKK"];

/** One form for customers and vendors. */
export function ContactForm({
  action,
  contact,
  kind,
  defaultTerms,
  submitLabel,
  home,
  currencyLocked,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  contact?: ContactValues;
  kind: "customer" | "vendor";
  defaultTerms: number;
  submitLabel: string;
  home?: string;
  currencyLocked?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = (k: keyof ContactValues) => state?.values?.[k] ?? (contact?.[k] == null ? "" : String(contact[k]));
  return (
    <form action={formAction} className="grid gap-5">
      <FormMessage state={state} />
      {contact?.id && <input type="hidden" name="id" value={contact.id} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="pn-label" htmlFor="displayName">Display name</label>
          <input className="pn-input" id="displayName" name="displayName" required defaultValue={v("displayName")} placeholder={kind === "customer" ? "e.g. Northwind Traders" : "e.g. City Power & Light"} />
        </div>
        <div>
          <label className="pn-label" htmlFor="companyName">Company name <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="companyName" name="companyName" defaultValue={v("companyName")} />
        </div>
        <div>
          <label className="pn-label" htmlFor="email">Email</label>
          <input className="pn-input" id="email" name="email" type="email" defaultValue={v("email")} />
        </div>
        <div>
          <label className="pn-label" htmlFor="phone">Phone</label>
          <input className="pn-input" id="phone" name="phone" defaultValue={v("phone")} />
        </div>
      </div>
      <div>
        <label className="pn-label" htmlFor="address">{kind === "customer" ? "Billing address" : "Address"}</label>
        <textarea className="pn-input" id="address" name="address" rows={3} defaultValue={v("address")} />
      </div>
      <div className="grid gap-5 sm:grid-cols-[200px_200px_1fr]">
        <div>
          <label className="pn-label" htmlFor="terms">Payment terms (days)</label>
          <input className="pn-input" id="terms" name="terms" inputMode="numeric" defaultValue={v("terms")} placeholder={`${defaultTerms} (company default)`} />
        </div>
        <div>
          <label className="pn-label" htmlFor="currency">Currency</label>
          <input className="pn-input uppercase" id="currency" name="currency" list="currency-list" maxLength={3} defaultValue={v("currency")} placeholder={home ? `${home} (your currency)` : "Your currency"} readOnly={currencyLocked} />
          <datalist id="currency-list">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
          <p className="pn-hint">{currencyLocked ? "Fixed once documents exist." : `What you ${kind === "customer" ? "bill them" : "pay them"} in.`}</p>
        </div>
        <div>
          <label className="pn-label" htmlFor="notes">Notes</label>
          <input className="pn-input" id="notes" name="notes" defaultValue={v("notes")} />
        </div>
      </div>
      {contact?.id && (
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isActive" value="1" defaultChecked={contact.isActive !== false} /> Active
        </label>
      )}
      <div><SubmitButton>{submitLabel}</SubmitButton></div>
    </form>
  );
}
