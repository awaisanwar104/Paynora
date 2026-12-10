"use client";
import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { formatAmount, parseAmount } from "@/lib/money";
import { FxField, type SavedRates } from "./doc-extras";

export type OpenDoc = { id: string; label: string; date: string; dueDate: string; total: string; open: string; openMinor: string };
type Party = { id: string; displayName: string };
type Acct = { id: string; label: string };

/**
 * Shared form for receiving a customer payment and paying vendor bills: pick who, tick the
 * open documents, adjust amounts. The payment amount is the sum of what is applied.
 */
export function ApplyForm({
  kind, parties, partyId, docs, accounts, currency, today, preselect, action, home = currency, savedRates = {},
}: {
  kind: "payment" | "billpayment"; parties: Party[]; partyId?: string; docs: OpenDoc[]; accounts: Acct[];
  currency: string; today: string; preselect?: string; action: (s: FormState, f: FormData) => Promise<FormState>;
  home?: string; savedRates?: SavedRates;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(action, undefined);
  const isPay = kind === "payment";
  const base = isPay ? "/sales/payments/new?customer=" : "/expenses/pay/new?vendor=";
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [memo, setMemo] = useState("");
  const [fxRate, setFxRate] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(docs.map((d) => [d.id, preselect ? (d.id === preselect ? d.open : "") : docs.length === 1 ? d.open : ""])),
  );

  const { total, bad } = useMemo(() => {
    let total = 0n, bad = false;
    for (const d of docs) {
      try {
        const v = parseAmount(amounts[d.id] ?? "", currency) ?? 0n;
        if (v < 0n || v > BigInt(d.openMinor)) bad = true;
        total += v;
      } catch { bad = true; }
    }
    return { total, bad };
  }, [amounts, docs, currency]);

  const applications = docs.map((d) => ({ docId: d.id, amount: amounts[d.id] ?? "" })).filter((a) => a.amount.trim());
  const payload = isPay
    ? { customerId: partyId ?? "", date, amount: formatAmount(total, currency), depositAccountId: accountId, method, reference, memo, fxRate, applications }
    : { vendorId: partyId ?? "", date, amount: formatAmount(total, currency), paymentAccountId: accountId, reference, memo, fxRate, applications };
  const allChecked = docs.length > 0 && docs.every((d) => amounts[d.id] === d.open);

  return (
    <form action={formAction} className="grid gap-6">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <FormMessage state={state} />
      <section className="pn-card grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-4">
        <div className="xl:col-span-2">
          <label className="pn-label" htmlFor="party">{isPay ? "Customer" : "Vendor"}</label>
          <select className="pn-input" id="party" value={partyId ?? ""} onChange={(e) => router.replace(base + e.target.value)}>
            <option value="">Choose…</option>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="date">{isPay ? "Payment date" : "Payment date"}</label>
          <input className="pn-input" type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className="pn-label" htmlFor="account">{isPay ? "Deposit to" : "Pay from"}</label>
          <select className="pn-input" id="account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
        {currency !== home && <FxField currency={currency} home={home} saved={savedRates} value={fxRate} onChange={setFxRate} />}
        {isPay && (
          <div>
            <label className="pn-label" htmlFor="method">Method <span className="font-normal text-muted">(optional)</span></label>
            <input className="pn-input" id="method" list="methods" value={method} onChange={(e) => setMethod(e.target.value)} />
            <datalist id="methods"><option value="Bank transfer" /><option value="Card" /><option value="Cash" /><option value="Check" /></datalist>
          </div>
        )}
        <div>
          <label className="pn-label" htmlFor="reference">Reference <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={isPay ? "Check or transfer no." : "Check no."} />
        </div>
        <div className={isPay ? "md:col-span-2" : "md:col-span-2 xl:col-span-3"}>
          <label className="pn-label" htmlFor="memo">Memo <span className="font-normal text-muted">(optional)</span></label>
          <input className="pn-input" id="memo" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>
      </section>

      <section className="pn-card overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-[16px]">{isPay ? "Open invoices" : "Open bills"}</h2>
          {docs.length > 1 && (
            <button type="button" className="pn-btn pn-btn-ghost pn-btn-sm" onClick={() => setAmounts(Object.fromEntries(docs.map((d) => [d.id, allChecked ? "" : d.open])))}>
              {allChecked ? "Clear all" : "Pay all in full"}
            </button>
          )}
        </div>
        {!partyId ? <p className="p-5 text-muted">Choose a {isPay ? "customer" : "vendor"} to see what&apos;s open.</p>
          : docs.length === 0 ? <p className="p-5 text-muted">Nothing open for this {isPay ? "customer" : "vendor"}.</p> : (
          <table className="pn-table mt-3">
            <thead><tr><th className="w-10" /><th>{isPay ? "Invoice" : "Bill"}</th><th>Date</th><th>Due</th><th className="pn-num">Total</th><th className="pn-num">Open</th><th className="w-[160px] pn-num">Payment</th></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <input type="checkbox" aria-label={`Pay ${d.label}`} checked={!!amounts[d.id]?.trim()} onChange={(e) => setAmounts((a) => ({ ...a, [d.id]: e.target.checked ? d.open : "" }))} />
                  </td>
                  <td className="font-medium">{d.label}</td>
                  <td className="text-muted">{d.date}</td>
                  <td className="text-muted">{d.dueDate}</td>
                  <td className="pn-num">{d.total}</td>
                  <td className="pn-num">{d.open}</td>
                  <td className="py-2"><input className="pn-input text-right" inputMode="decimal" aria-label={`Amount for ${d.label}`} value={amounts[d.id] ?? ""} onChange={(e) => setAmounts((a) => ({ ...a, [d.id]: e.target.value }))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex justify-end gap-8 border-t border-line p-5 text-[16px]">
          <span className="text-muted">{isPay ? "Amount received" : "Amount paid"}</span>
          <span className="text-[20px] font-semibold tabular-nums">{formatAmount(total, currency, { symbol: true })}</span>
        </div>
      </section>
      {bad && <p className="pn-alert pn-alert-error">An amount is not valid or is more than what is open.</p>}
      <div className="flex items-center gap-4">
        <SubmitButton disabled={!partyId || !accountId || bad || total <= 0n} pendingText="Saving…">{isPay ? "Save payment" : "Save bill payment"}</SubmitButton>
        {accounts.length === 0 && <p className="text-[13px] text-danger">Add a bank or cash account first.</p>}
      </div>
    </form>
  );
}
