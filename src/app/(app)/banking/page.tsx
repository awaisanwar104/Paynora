import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { bankOverview, matchCandidates } from "@/lib/banking/service";
import { categoryOptions } from "@/lib/banking/options";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { BulkAdd, ReviewRow, UndoButton } from "@/components/banking/review-row";
import { addManyAction, reviewAction } from "./actions";

export const metadata = { title: "Banking" };

const TABS = [
  { key: "review", label: "For review", status: ["FOR_REVIEW"] },
  { key: "posted", label: "In your books", status: ["ADDED", "MATCHED"] },
  { key: "excluded", label: "Excluded", status: ["EXCLUDED"] },
] as const;

const SOURCE_LABEL: Record<string, string> = { invoice: "Invoice", payment: "Payment", bill: "Bill", "bill payment": "Bill payment", expense: "Expense", manual: "Journal entry", bank: "Bank" };

export default async function BankingPage({ searchParams }: { searchParams: Promise<{ account?: string; tab?: string; imported?: string; added?: string; dup?: string; auto?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const canPost = ctx.can("ledger.post");
  const accounts = await bankOverview(companyId);
  const accountId = accounts.some((a) => a.id === sp.account) ? sp.account : undefined;
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const [rows, counts, options] = await Promise.all([
    db.bankTransaction.findMany({
      where: { companyId, status: { in: [...tab.status] }, ...(accountId ? { accountId } : {}) },
      include: { account: { select: { name: true } }, category: { select: { code: true, name: true } }, receipts: { select: { id: true } } },
      orderBy: [{ date: tab.key === "review" ? "asc" : "desc" }, { createdAt: "asc" }],
      take: 200,
    }),
    db.bankTransaction.groupBy({ by: ["status"], where: { companyId, ...(accountId ? { accountId } : {}) }, _count: true }),
    canPost ? categoryOptions(companyId) : Promise.resolve([]),
  ]);
  const count = (s: readonly string[]) => counts.filter((c) => s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const href = (p: { account?: string; tab?: string }) => {
    const q = new URLSearchParams();
    const a = "account" in p ? p.account : accountId;
    const t = "tab" in p ? p.tab : tab.key;
    if (a) q.set("account", a);
    if (t && t !== "review") q.set("tab", t);
    return `/banking${q.size ? `?${q}` : ""}`;
  };
  const review = tab.key === "review" && canPost
    ? await Promise.all(rows.map(async (t) => ({
        id: t.id, date: formatDate(t.date), description: t.description, amount: String(t.amount), currency: cur, accountId: t.accountId, accountName: t.account.name,
        payee: t.payee ?? "", categoryAccountId: t.categoryAccountId ?? "", source: t.suggestionSource,
        matches: (await matchCandidates(companyId, t.id)).map((m) => ({ entryId: m.entryId, label: `${SOURCE_LABEL[m.source] ?? m.source} #${m.number}${m.memo ? ` · ${m.memo.slice(0, 40)}` : ""} · ${formatDate(m.date)}` })),
      })))
    : [];

  return (
    <>
      <PageHeader
        title="Banking"
        description="Bring in statements from your bank and cards, then put each line in your books."
        actions={canPost && <Link href={`/banking/import${accountId ? `?account=${accountId}` : ""}`} className="pn-btn pn-btn-primary">Import statement</Link>}
      />
      {sp.imported && (
        <p className="pn-alert pn-alert-success mb-6" role="status">
          Imported {sp.added} new line{sp.added === "1" ? "" : "s"}{sp.dup && sp.dup !== "0" ? `, skipped ${sp.dup} already imported` : ""}{sp.auto && sp.auto !== "0" ? `, ${sp.auto} added automatically by your rules` : ""}.
        </p>
      )}
      {accounts.length === 0 ? (
        <EmptyState title="No bank accounts yet">Add a bank, cash or credit card account in your <Link className="text-brand-text underline" href="/accounts/new">chart of accounts</Link> first.</EmptyState>
      ) : (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {accounts.map((a) => (
            <Link key={a.id} href={href({ account: a.id === accountId ? undefined : a.id })} className={`pn-card block p-5 transition-colors hover:border-brand-text/40 ${a.id === accountId ? "border-brand ring-1 ring-brand" : ""}`}>
              <p className="flex items-center justify-between text-[13px] font-medium text-muted"><span>{a.name}</span><span>{a.detailType}</span></p>
              <p className="mt-1 text-[22px] font-semibold"><Money minor={a.balance} currency={cur} /></p>
              <p className="mt-1 text-[13px] text-muted">
                {a.forReview > 0 ? <span className="font-medium text-brand-text">{a.forReview} to review</span> : "Nothing to review"}
                {" · "}{a.lastReconciled ? `reconciled to ${formatDate(a.lastReconciled.statementDate)}` : "never reconciled"}
              </p>
            </Link>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <Link key={t.key} href={href({ tab: t.key })} className={`pn-btn pn-btn-sm ${t.key === tab.key ? "pn-btn-primary" : "pn-btn-secondary"}`}>
            {t.label} <span className="ml-1 opacity-70">{count(t.status)}</span>
          </Link>
        ))}
        {accountId && <Link href={href({ account: undefined })} className="pn-btn pn-btn-ghost pn-btn-sm">Show all accounts</Link>}
        {tab.key === "review" && canPost && rows.length > 0 && <div className="ml-auto"><BulkAdd action={addManyAction} count={rows.length} /></div>}
      </div>

      {rows.length === 0 ? (
        <EmptyState title={tab.key === "review" ? "All caught up" : "Nothing here yet"}>
          {tab.key === "review" && (canPost ? <>Import a CSV or OFX/QFX statement from your bank to start. <div className="mt-4"><Link href="/banking/import" className="pn-btn pn-btn-primary">Import statement</Link></div></> : "No bank lines are waiting.")}
        </EmptyState>
      ) : tab.key === "review" && canPost ? (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[960px]">
            <thead><tr><th /><th>Date</th><th colSpan={4}>Description · payee · category · amount</th></tr></thead>
            <tbody>{review.map((t) => <ReviewRow key={t.id} t={t} options={options} action={reviewAction} />)}</tbody>
          </table>
        </div>
      ) : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table">
            <thead><tr><th>Date</th><th>Description</th><th>Account</th><th>{tab.key === "excluded" ? "" : "Category"}</th><th className="pn-num">Amount</th><th /></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td className="text-muted whitespace-nowrap">{formatDate(t.date)}</td>
                  <td>
                    <span className="font-medium">{t.payee || t.description}</span>
                    {t.payee && <span className="block text-[12px] text-muted">{t.description}</span>}
                    {t.receipts.length > 0 && <span className="pn-badge pn-badge-info ml-0 mt-1">Receipt</span>}
                  </td>
                  <td className="text-muted">{t.account.name}</td>
                  <td>
                    {t.status === "MATCHED" ? <span className="pn-badge pn-badge-info">Matched</span> : t.category ? `${t.category.code} ${t.category.name}` : ""}
                    {t.journalEntryId && <Link className="ml-2 text-[12px] text-brand-text underline" href={`/journal/${t.journalEntryId}`}>entry</Link>}
                  </td>
                  <td className={`pn-num ${t.amount > 0n ? "text-success" : ""}`}><Money minor={t.amount} currency={cur} /></td>
                  <td className="text-right">{canPost && <UndoButton id={t.id} action={reviewAction} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length === 200 && <p className="mt-3 text-[13px] text-muted">Showing the first 200 lines.</p>}
    </>
  );
}
