import Link from "next/link";
import { requireCompany } from "@/lib/auth";
import { db } from "@/lib/db";
import { accountBalances, profitAndLoss } from "@/lib/ledger/service";
import { fiscalYearStart, formatDate, monthStart } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { Money, PageHeader } from "@/components/page-header";
import { lowStock } from "@/lib/inventory/service";
import { formatQuantity } from "@/lib/documents/calc";
import { ChannelSection } from "./channel-section";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ welcome?: string; denied?: string; period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireCompany();
  const { company } = ctx;
  const cur = company.currency;
  const now = new Date();
  const fyStart = fiscalYearStart(now, company.fiscalYearStartMonth);

  const [balances, ytd, mtd, recent, entryCount, months] = await Promise.all([
    accountBalances(company.id),
    profitAndLoss(company.id, fyStart, now),
    profitAndLoss(company.id, monthStart(now), now),
    db.journalEntry.findMany({
      where: { companyId: company.id },
      orderBy: [{ date: "desc" }, { number: "desc" }],
      take: 6,
      include: { lines: { select: { debit: true } } },
    }),
    db.journalEntry.count({ where: { companyId: company.id } }),
    monthlyNet(company.id),
  ]);
  const [low, due] = await Promise.all([
    lowStock(company.id),
    db.recurringTemplate.findMany({ where: { companyId: company.id, OR: [{ lastError: { not: null } }] }, select: { id: true, name: true, lastError: true }, take: 3 }),
  ]);

  const cash = balances
    .filter((b) => b.type === "ASSET" && (b.detailType === "Bank" || b.detailType === "Cash"))
    .reduce((s, b) => s + b.balance, 0n);
  const receivable = balances.find((b) => b.detailType === "Accounts receivable")?.balance ?? 0n;
  const payable = balances.find((b) => b.detailType === "Accounts payable")?.balance ?? 0n;
  const maxAbs = months.reduce((m, x) => [m, abs(x.income), abs(x.expense)].reduce((a, b) => (b > a ? b : a)), 1n);

  return (
    <>
      <PageHeader
        title={sp.welcome ? `Welcome to Paynora, ${ctx.user.name.split(" ")[0]}` : "Dashboard"}
        description={`${company.name} · Fiscal year from ${formatDate(fyStart)}`}
        actions={ctx.can("ledger.post") && (
          <>
            <Link href="/expenses/spend/new" className="pn-btn pn-btn-secondary">New expense</Link>
            <Link href="/sales/invoices/new" className="pn-btn pn-btn-primary">New invoice</Link>
          </>
        )}
      />
      {sp.denied && (
        <div role="alert" className="pn-alert pn-alert-error mb-6">Your role doesn&apos;t allow that. Ask an owner or admin for access.</div>
      )}
      {(low.length > 0 || due.length > 0) && (
        <section className="pn-card mb-6 border-l-4 border-warning p-5" aria-label="Needs attention">
          {low.length > 0 && (
            <p><strong>Low stock:</strong>{" "}
              {low.slice(0, 6).map((i, n) => <span key={i.id}>{n > 0 && ", "}<Link href={`/inventory/${i.id}`} className="text-brand-text hover:underline">{i.name}</Link> ({formatQuantity(i.qtyOnHand)} left)</span>)}
              {low.length > 6 && ` and ${low.length - 6} more`}.{" "}
              {ctx.can("ledger.post") && <Link href="/expenses/purchase-orders/new" className="text-brand-text hover:underline">Order more</Link>}
            </p>
          )}
          {due.map((t) => <p key={t.id} className="mt-1"><strong>Recurring paused:</strong> {t.name}: {t.lastError} <Link href="/recurring" className="text-brand-text hover:underline">Fix</Link></p>)}
        </section>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Stat label="Cash in bank" value={<Money minor={cash} currency={cur} />} note="Bank and cash accounts" />
        <Stat label="Net income (YTD)" value={<Money minor={ytd.netIncome} currency={cur} />} note={`Income ${formatAmount(ytd.totalIncome, cur, { symbol: true })}`} tone={ytd.netIncome >= 0n ? "pos" : "neg"} />
        <Stat label="This month" value={<Money minor={mtd.netIncome} currency={cur} />} note={`Expenses ${formatAmount(mtd.totalExpenses, cur, { symbol: true })}`} />
        <Stat label="Owed to you / by you" value={<span className="tabular-nums">{formatAmount(receivable, cur, { symbol: true })}</span>} note={<>Payables {formatAmount(payable, cur, { symbol: true })} · <Link href="/reports/ar-aging" className="text-brand-text hover:underline">Aging</Link></>} />
      </div>

      <ChannelSection companyId={company.id} currency={cur} canPost={ctx.can("ledger.post")} period={sp.period} from={sp.from} to={sp.to} />

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="pn-card p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[20px] leading-[30px]">Income and expenses</h2>
            <span className="text-muted text-[13px]">Last 6 months</span>
          </div>
          <div className="mt-6 flex h-[180px] items-end gap-4" role="img" aria-label="Monthly income and expenses chart">
            {months.map((m) => (
              <div key={m.label} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-[150px] w-full items-end justify-center gap-1.5">
                  <div className="w-1/3 max-w-[22px] rounded-t-md bg-brand" style={{ height: `${pct(m.income, maxAbs)}%` }} title={`Income ${formatAmount(m.income, cur)}`} />
                  <div className="w-1/3 max-w-[22px] rounded-t-md bg-mint" style={{ height: `${pct(m.expense, maxAbs)}%` }} title={`Expenses ${formatAmount(m.expense, cur)}`} />
                </div>
                <span className="text-[12px] text-muted">{m.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-5 text-[13px] text-muted">
            <span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-brand" />Income</span>
            <span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-mint" />Expenses</span>
          </div>
        </section>

        <section className="pn-card overflow-hidden">
          <div className="flex items-center justify-between p-6 pb-4">
            <h2 className="text-[20px] leading-[30px]">Recent activity</h2>
            <Link href="/journal" className="pn-btn pn-btn-ghost pn-btn-sm">View all</Link>
          </div>
          {recent.length === 0 ? (
            <GetStarted canPost={ctx.can("ledger.post")} />
          ) : (
            <table className="pn-table">
              <tbody>
                {recent.map((e) => (
                  <tr key={e.id}>
                    <td className="w-16 font-mono text-[13px] text-muted">#{e.number}</td>
                    <td>
                      <Link className="font-medium hover:text-brand-text" href={`/journal/${e.id}`}>{e.memo || "Journal entry"}</Link>
                      <div className="text-[12px] text-muted">{formatDate(e.date)}</div>
                    </td>
                    <td className="pn-num font-medium">{formatAmount(e.lines.reduce((s, l) => s + l.debit, 0n), cur, { symbol: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {entryCount > 0 && entryCount < 3 && <GetStarted canPost={ctx.can("ledger.post")} compact />}
        </section>
      </div>
    </>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: "pos" | "neg" }) {
  return (
    <div className="pn-card grid gap-1 p-6">
      <div className="text-[13px] font-medium text-muted">{label}</div>
      <div className={`text-[28px] font-semibold leading-[36px] tracking-tight ${tone === "neg" ? "text-danger" : ""}`}>{value}</div>
      {note && <div className="text-[13px] text-muted">{note}</div>}
    </div>
  );
}

function GetStarted({ canPost, compact }: { canPost: boolean; compact?: boolean }) {
  return (
    <div className={`px-6 pb-6 ${compact ? "pt-2" : ""}`}>
      <p className="text-muted mb-3">Get your books going:</p>
      <ol className="grid gap-2 list-decimal pl-5">
        <li><Link className="text-brand-text font-medium hover:underline" href="/accounts">Review your chart of accounts</Link></li>
        {canPost && <li><Link className="text-brand-text font-medium hover:underline" href="/journal/new">Enter your opening balances</Link> as a journal entry</li>}
        <li><Link className="text-brand-text font-medium hover:underline" href="/settings/team">Invite your accountant</Link></li>
      </ol>
    </div>
  );
}

const abs = (x: bigint) => (x < 0n ? -x : x);
const pct = (x: bigint, max: bigint) => Math.min(100, Math.max(2, Number((abs(x) * 100n) / max)));

async function monthlyNet(companyId: string) {
  const now = new Date();
  const out: { label: string; income: bigint; expense: bigint }[] = [];
  for (let i = 5; i >= 0; i--) {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 0));
    const pl = await profitAndLoss(companyId, from, to);
    out.push({ label: from.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }), income: pl.totalIncome, expense: pl.totalExpenses });
  }
  return out;
}
