import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { assetAccountOptions } from "@/lib/assets/form-data";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { saveAssetAction } from "../actions";

export const metadata = { title: "Add fixed asset" };

export default async function NewAssetPage() {
  const ctx = await requirePermission("ledger.post");
  const o = await assetAccountOptions(ctx.company.id);
  const sel = (name: string, label: string, opts: { id: string; label: string }[], blank?: string, def?: string) => (
    <div><label className="pn-label" htmlFor={name}>{label}</label>
      <select className="pn-input" id={name} name={name} defaultValue={def}>{blank !== undefined && <option value="">{blank}</option>}{opts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
    </div>
  );
  return (
    <>
      <PageHeader title="Add fixed asset" description="This doesn't record the purchase; post that as a bill, expense or journal entry to the asset account." />
      <div className="pn-card max-w-[760px] p-6">
        <ActionForm action={saveAssetAction} button="Save asset" className="pn-btn pn-btn-primary">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="pn-label" htmlFor="name">Name</label><input className="pn-input" id="name" name="name" required placeholder="Delivery van" /></div>
            <div className="sm:col-span-2"><label className="pn-label" htmlFor="description">Description</label><input className="pn-input" id="description" name="description" placeholder="Serial number, location…" /></div>
            <div><label className="pn-label" htmlFor="purchaseDate">Bought on</label><input className="pn-input" type="date" id="purchaseDate" name="purchaseDate" defaultValue={todayISO()} required /></div>
            <div><label className="pn-label" htmlFor="cost">Cost</label><input className="pn-input" id="cost" name="cost" inputMode="decimal" required /></div>
            <div><label className="pn-label" htmlFor="salvage">Salvage value</label><input className="pn-input" id="salvage" name="salvage" inputMode="decimal" placeholder="0" /></div>
            <div className="flex gap-2">
              <div><label className="pn-label" htmlFor="lifeYears">Useful life: years</label><input className="pn-input w-[100px]" id="lifeYears" name="lifeYears" type="number" min="0" max="100" defaultValue="5" /></div>
              <div><label className="pn-label" htmlFor="lifeMonths">+ months</label><input className="pn-input w-[100px]" id="lifeMonths" name="lifeMonths" type="number" min="0" max="11" defaultValue="0" /></div>
            </div>
            {sel("assetAccountId", "Asset account (where the cost sits)", o.assetAccounts)}
            {sel("accumAccountId", "Accumulated depreciation", o.accumAccounts, "Create or use “Accumulated depreciation”")}
            {sel("expenseAccountId", "Depreciation expense", o.expenseAccounts, "Create or use “Depreciation”", o.defaultExpense)}
          </div>
        </ActionForm>
      </div>
    </>
  );
}
