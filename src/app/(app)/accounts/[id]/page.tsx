import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { accountRegister } from "@/lib/ledger/service";
import { TYPE_LABEL } from "@/lib/ledger/account-types";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { Money, PageHeader } from "@/components/page-header";
import { AccountForm } from "../account-form";
import { updateAccountAction } from "../actions";
import { ActiveToggle } from "./active-toggle";

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const reg = await accountRegister(ctx.company.id, id);
  if (!reg) notFound();
  const { account, rows, balance } = reg;
  const cur = ctx.company.currency;
  const parents = ctx.can("accounts.manage")
    ? await db.account.findMany({
        where: { companyId: ctx.company.id, parentId: null, isActive: true },
        select: { id: true, code: true, name: true, type: true },
        orderBy: { code: "asc" },
      })
    : [];
  return (
    <>
      <Link href="/accounts" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Chart of accounts</Link>
      <PageHeader
        title={`${account.code} · ${account.name}`}
        description={
          <>
            {TYPE_LABEL[account.type]} · {account.detailType}
            {!account.isActive && <span className="pn-badge pn-badge-neutral ml-2">Inactive</span>}
            {account.isSystem && <span className="pn-badge pn-badge-info ml-2">System account</span>}
          </>
        }
        actions={
          <div className="text-right">
            <div className="text-[13px] text-muted">Balance</div>
            <div className="text-[28px] font-semibold leading-[36px]"><Money minor={balance} currency={cur} /></div>
          </div>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <section className="pn-card overflow-hidden">
          <h2 className="p-6 pb-4 text-[20px] leading-[30px]">Register</h2>
          {rows.length === 0 ? (
            <p className="px-6 pb-6 text-muted">No transactions in this account yet.</p>
          ) : (
            <table className="pn-table">
              <thead>
                <tr>
                  <th>Date</th><th>Entry</th><th>Description</th>
                  <th className="pn-num">Debit</th><th className="pn-num">Credit</th><th className="pn-num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{formatDate(r.entry.date)}</td>
                    <td><Link className="font-mono text-[13px] text-brand-text hover:underline" href={`/journal/${r.entry.id}`}>#{r.entry.number}</Link></td>
                    <td className="max-w-[280px] truncate">{r.description || r.entry.memo || "—"}</td>
                    <td className="pn-num">{r.debit ? formatAmount(r.debit, cur) : ""}</td>
                    <td className="pn-num">{r.credit ? formatAmount(r.credit, cur) : ""}</td>
                    <td className="pn-num font-medium"><Money minor={r.running} currency={cur} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {ctx.can("accounts.manage") && (
          <aside className="grid content-start gap-6">
            <section className="pn-card p-6">
              <h2 className="mb-4 text-[20px] leading-[30px]">Edit account</h2>
              <AccountForm action={updateAccountAction} account={account} parents={parents} submitLabel="Save changes" />
            </section>
            {!account.isSystem && <ActiveToggle id={account.id} active={account.isActive} />}
          </aside>
        )}
      </div>
    </>
  );
}
