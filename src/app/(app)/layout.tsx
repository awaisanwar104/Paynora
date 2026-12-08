import Link from "next/link";
import { requireCompany } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";
import { CommandPalette, PaletteButton, type Command } from "@/components/command-palette";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCompany();
  const hidden = ctx.can("audit.view") ? [] : ["/audit"];
  const commands: Command[] = [
    { label: "Dashboard", href: "/dashboard", group: "Go to" },
    { label: "Chart of accounts", href: "/accounts", group: "Go to", keywords: "coa ledger" },
    { label: "Journal entries", href: "/journal", group: "Go to", keywords: "transactions" },
    { label: "Reports", href: "/reports", group: "Go to" },
    { label: "Profit and loss", href: "/reports/profit-and-loss", group: "Reports", keywords: "p&l income statement" },
    { label: "Balance sheet", href: "/reports/balance-sheet", group: "Reports" },
    { label: "Trial balance", href: "/reports/trial-balance", group: "Reports" },
    { label: "Cash flow statement", href: "/reports/cash-flow", group: "Reports", keywords: "cashflow" },
    { label: "General ledger", href: "/reports/general-ledger", group: "Reports", keywords: "gl detail" },
    { label: "Sales by customer", href: "/reports/sales-by-customer", group: "Reports", keywords: "revenue" },
    { label: "Expenses by vendor", href: "/reports/expenses-by-vendor", group: "Reports", keywords: "spending" },
    { label: "Profit and loss by month", href: "/reports/profit-and-loss?columns=month&preset=this-year", group: "Reports", keywords: "monthly p&l" },
    { label: "Receivables aging", href: "/reports/ar-aging", group: "Reports", keywords: "ar who owes overdue" },
    { label: "Payables aging", href: "/reports/ap-aging", group: "Reports", keywords: "ap bills owed" },
    { label: "Invoices", href: "/sales", group: "Go to", keywords: "sales" },
    { label: "Customers", href: "/sales/customers", group: "Go to", keywords: "clients" },
    { label: "Products and services", href: "/sales/items", group: "Go to", keywords: "items" },
    { label: "Bills", href: "/expenses", group: "Go to", keywords: "payables" },
    { label: "Expenses", href: "/expenses/spend", group: "Go to", keywords: "spending receipts" },
    { label: "Vendors", href: "/expenses/vendors", group: "Go to", keywords: "suppliers" },
    { label: "Sales tax", href: "/taxes", group: "Go to", keywords: "vat gst" },
    { label: "Banking", href: "/banking", group: "Go to", keywords: "bank feed transactions review" },
    { label: "Bank rules", href: "/banking/rules", group: "Go to", keywords: "categorize automatic" },
    { label: "Reconcile", href: "/banking/reconcile", group: "Go to", keywords: "statement match" },
    { label: "Receipts", href: "/banking/receipts", group: "Go to", keywords: "photo upload scan" },
    ...(ctx.can("audit.view") ? [{ label: "Audit log", href: "/audit", group: "Go to", keywords: "history changes" }] : []),
    { label: "Company settings", href: "/settings", group: "Settings", keywords: "lock date close books" },
    { label: "Team and roles", href: "/settings/team", group: "Settings", keywords: "users invite members" },
    { label: "Switch company", href: "/companies", group: "Settings" },
    ...(ctx.can("ledger.post") ? [
      { label: "New journal entry", href: "/journal/new", group: "Create", keywords: "add post" },
      { label: "New invoice", href: "/sales/invoices/new", group: "Create", keywords: "bill customer" },
      { label: "Receive payment", href: "/sales/payments/new", group: "Create", keywords: "customer paid" },
      { label: "New bill", href: "/expenses/bills/new", group: "Create", keywords: "vendor" },
      { label: "Pay bills", href: "/expenses/pay/new", group: "Create", keywords: "vendor payment" },
      { label: "New expense", href: "/expenses/spend/new", group: "Create", keywords: "receipt spend" },
      { label: "Import bank statement", href: "/banking/import", group: "Create", keywords: "csv ofx qfx upload" },
      { label: "Upload receipt", href: "/banking/receipts", group: "Create", keywords: "photo" },
      { label: "New customer", href: "/sales/customers/new", group: "Create" },
      { label: "New vendor", href: "/expenses/vendors/new", group: "Create" },
    ] : []),
    ...(ctx.can("accounts.manage") ? [{ label: "New account", href: "/accounts/new", group: "Create" }] : []),
  ];
  return (
    <div className="grid min-h-screen grid-cols-[232px_1fr]">
      <aside className="bg-midnight">
        <div className="sticky top-0 h-screen">
          <Sidebar hidden={hidden} />
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-4 border-b border-line bg-surface/90 px-8 backdrop-blur">
          <PaletteButton />
          <div className="ml-auto flex items-center gap-4">
            <Link href="/companies" className="font-semibold hover:text-brand-text" title="Switch company">
              {ctx.company.name}
            </Link>
            <span className="text-muted">·</span>
            <span className="text-muted">{ctx.user.name}</span>
            <form action={logoutAction}>
              <button className="pn-btn pn-btn-ghost pn-btn-sm">Log out</button>
            </form>
          </div>
        </header>
        <main className="mx-auto max-w-[1200px] px-8 py-8">{children}</main>
      </div>
      <CommandPalette commands={commands} />
    </div>
  );
}
