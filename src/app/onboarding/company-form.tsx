"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { CURRENCIES } from "@/lib/money";
import { INDUSTRIES } from "@/lib/ledger/coa-templates";
import { MONTHS } from "@/lib/dates";
import { createCompanyAction } from "./actions";

const COUNTRIES: [string, string][] = [
  ["US", "United States"], ["GB", "United Kingdom"], ["PK", "Pakistan"], ["IN", "India"], ["AE", "United Arab Emirates"],
  ["SA", "Saudi Arabia"], ["CA", "Canada"], ["AU", "Australia"], ["DE", "Germany"], ["JP", "Japan"],
];

export function CompanyForm() {
  const [state, action] = useActionState(createCompanyAction, undefined);
  return (
    <form action={action} className="grid gap-5">
      <FormMessage state={state} />
      <div>
        <label className="pn-label" htmlFor="name">Company name</label>
        <input className="pn-input" id="name" name="name" defaultValue={state?.values?.name} required autoFocus placeholder="e.g. Blue Harbor Cafe" />
      </div>
      <div>
        <label className="pn-label" htmlFor="legalName">Legal name <span className="text-muted font-normal">(optional)</span></label>
        <input className="pn-input" id="legalName" name="legalName" defaultValue={state?.values?.legalName} placeholder="e.g. Blue Harbor Hospitality LLC" />
      </div>
      <div className="grid sm:grid-cols-2 gap-5">
        <div>
          <label className="pn-label" htmlFor="industry">Industry</label>
          <select className="pn-input" id="industry" name="industry" key={"i" + (state?.values?.industry ?? "")} defaultValue={state?.values?.industry ?? "General"}>
            {INDUSTRIES.map((i) => <option key={i}>{i}</option>)}
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="country">Country</label>
          <select className="pn-input" id="country" name="country" key={"c" + (state?.values?.country ?? "")} defaultValue={state?.values?.country ?? "US"}>
            {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="currency">Home currency</label>
          <select className="pn-input" id="currency" name="currency" key={"u" + (state?.values?.currency ?? "")} defaultValue={state?.values?.currency ?? "USD"}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <p className="pn-hint">Can&apos;t be changed once you have transactions.</p>
        </div>
        <div>
          <label className="pn-label" htmlFor="fy">Fiscal year starts in</label>
          <select className="pn-input" id="fy" name="fiscalYearStartMonth" key={"f" + (state?.values?.fiscalYearStartMonth ?? "")} defaultValue={state?.values?.fiscalYearStartMonth ?? "1"}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="pn-label" htmlFor="taxId">Tax ID <span className="text-muted font-normal">(optional)</span></label>
        <input className="pn-input" id="taxId" name="taxId" defaultValue={state?.values?.taxId} placeholder="EIN, NTN, VAT number…" />
      </div>
      <SubmitButton pendingText="Setting up your books…">Create company</SubmitButton>
    </form>
  );
}
