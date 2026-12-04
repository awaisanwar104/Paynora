import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";

export const metadata = { title: "Reports" };

const REPORTS = [
  { href: "/reports/profit-and-loss", title: "Profit and loss", text: "Income minus expenses for a period. Also called an income statement." },
  { href: "/reports/balance-sheet", title: "Balance sheet", text: "What you own, what you owe and your equity on a date." },
  { href: "/reports/trial-balance", title: "Trial balance", text: "Every account's debit or credit balance. Proves your books balance." },
];

export default async function ReportsPage() {
  await requirePermission("ledger.view");
  return (
    <>
      <PageHeader title="Reports" description="Financial statements built straight from your ledger. More reports arrive in Part 3." />
      <div className="grid gap-4 md:grid-cols-3">
        {REPORTS.map((r) => (
          <Link key={r.href} href={r.href} className="pn-card block p-6 transition-colors hover:border-brand-text/40">
            <h2 className="text-[20px] leading-[30px]">{r.title}</h2>
            <p className="mt-2 text-muted">{r.text}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
