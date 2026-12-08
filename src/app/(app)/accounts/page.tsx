import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { accountBalances } from "@/lib/ledger/service";
import { ACCOUNT_TYPES } from "@/lib/ledger/account-types";
import { Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Chart of accounts" };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ inactive?: string; q?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const q = (sp.q ?? "").trim().toLowerCase();
  const all = await accountBalances(ctx.company.id);
  const rows = all.filter(
    (a) => (sp.inactive ? true : a.isActive) && (!q || `${a.code} ${a.name} ${a.detailType}`.toLowerCase().includes(q)),
  );
  // order children right after their parent
  const ordered = rows.filter((r) => !r.parentId || !rows.some((p) => p.id === r.parentId))
    .flatMap((p) => [p, ...rows.filter((c) => c.parentId === p.id)]);

  return (
    <>
      <PageHeader
        title="Chart of accounts"
        description="Every account in your books, with its current balance."
        actions={ctx.can("accounts.manage") && <Link href="/accounts/new" className="pn-btn pn-btn-primary">New account</Link>}
      />
      <form className="mb-4 flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={sp.q} placeholder="Filter by code, name or type" className="pn-input max-w-[320px]" aria-label="Filter accounts" />
        <label className="flex items-center gap-2 text-muted">
          <input type="checkbox" name="inactive" value="1" defaultChecked={!!sp.inactive} /> Show inactive
        </label>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      <div className="grid gap-6">
        {ACCOUNT_TYPES.map((t) => {
          const group = ordered.filter((r) => r.type === t.value);
          if (group.length === 0) return null;
          const total = group.reduce((s, g) => s + g.balance, 0n);
          return (
            <section key={t.value} className="pn-card overflow-hidden">
              <table className="pn-table">
                <thead>
                  <tr>
                    <th className="w-24">Code</th>
                    <th>{t.label}</th>
                    <th>Detail type</th>
                    <th className="pn-num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {group.map((a) => (
                    <tr key={a.id} className={a.isActive ? "" : "opacity-60"}>
                      <td className="font-mono text-[13px] text-muted">{a.code}</td>
                      <td>
                        <Link href={`/accounts/${a.id}`} className={`font-medium hover:text-brand-text ${a.parentId ? "pl-6" : ""}`}>
                          {a.parentId && <span className="text-muted">↳ </span>}{a.name}
                        </Link>
                        {!a.isActive && <span className="pn-badge pn-badge-neutral ml-2">Inactive</span>}
                      </td>
                      <td className="text-muted">{a.detailType}</td>
                      <td className="pn-num"><Money minor={a.balance} currency={cur} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td />
                    <td>Total {t.label.toLowerCase()}</td>
                    <td />
                    <td className="pn-num"><Money minor={total} currency={cur} /></td>
                  </tr>
                </tfoot>
              </table>
            </section>
          );
        })}
      </div>
    </>
  );
}
