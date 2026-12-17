import Link from "next/link";
import { requireCompany } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { CommandPalette, PaletteButton, type Command } from "@/components/command-palette";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCompany();
  const hidden = [...(ctx.can("audit.view") ? [] : ["/audit"]), ...(ctx.can("payroll.manage") ? [] : ["/payroll"])];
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
    { label: "Inventory", href: "/inventory", group: "Go to", keywords: "stock items products shelf listings ebay facebook" },
    { label: "Sold items", href: "/inventory/sold", group: "Go to", keywords: "sales channel profit" },
    { label: "Sales channels", href: "/inventory/channels", group: "Go to", keywords: "ebay facebook amazon marketplace" },
    { label: "Import inventory", href: "/inventory/import", group: "Go to", keywords: "csv stock upload" },
    { label: "New inventory item", href: "/inventory/new", group: "Create", keywords: "stock product add" },
    { label: "Sales tax", href: "/taxes", group: "Go to", keywords: "vat gst" },
    { label: "Banking", href: "/banking", group: "Go to", keywords: "bank feed transactions review" },
    { label: "Bank rules", href: "/banking/rules", group: "Go to", keywords: "categorize automatic" },
    { label: "Reconcile", href: "/banking/reconcile", group: "Go to", keywords: "statement match" },
    { label: "Receipts", href: "/banking/receipts", group: "Go to", keywords: "photo upload scan" },
    { label: "Projects", href: "/projects", group: "Go to", keywords: "jobs profitability" },
    { label: "Time", href: "/time", group: "Go to", keywords: "timesheet hours tracking" },
    { label: "Bill time", href: "/time/bill", group: "Go to", keywords: "invoice hours unbilled" },
    ...(ctx.can("payroll.manage") ? [
      { label: "Payroll", href: "/payroll", group: "Go to", keywords: "pay runs salaries wages" },
      { label: "Employees", href: "/payroll/employees", group: "Go to", keywords: "staff team payroll" },
      { label: "Payroll taxes and deductions", href: "/payroll/items", group: "Go to", keywords: "withholding" },
      { label: "Payroll liabilities", href: "/payroll/liabilities", group: "Go to", keywords: "pay tax office" },
      { label: "Run payroll", href: "/payroll/run", group: "Create", keywords: "pay employees" },
      { label: "Add employee", href: "/payroll/employees/new", group: "Create", keywords: "hire staff" },
    ] : []),
    ...(ctx.can("api.manage") ? [
      { label: "API keys", href: "/settings/api", group: "Settings", keywords: "developers integration token" },
      { label: "Webhooks", href: "/settings/webhooks", group: "Settings", keywords: "integration events notify" },
    ] : []),
    ...(ctx.can("audit.view") ? [{ label: "Audit log", href: "/audit", group: "Go to", keywords: "history changes" }] : []),
    { label: "Company settings", href: "/settings", group: "Settings", keywords: "lock date close books" },
    { label: "Estimates", href: "/sales/estimates", group: "Go to", keywords: "quotes quotation" },
    { label: "Sales receipts", href: "/sales/receipts", group: "Go to", keywords: "cash sale" },
    { label: "Credit notes", href: "/sales/credits", group: "Go to", keywords: "refund credit memo return" },
    { label: "Late fees", href: "/sales/late-fees", group: "Go to", keywords: "overdue penalty" },
    { label: "Purchase orders", href: "/expenses/purchase-orders", group: "Go to", keywords: "po order supplier" },
    { label: "Vendor credits", href: "/expenses/credits", group: "Go to", keywords: "supplier refund return" },
    { label: "Recurring transactions", href: "/recurring", group: "Go to", keywords: "repeat schedule automatic monthly" },
    { label: "Fixed assets", href: "/assets", group: "Go to", keywords: "depreciation equipment" },
    { label: "Mileage", href: "/mileage", group: "Go to", keywords: "trips car miles km" },
    { label: "New estimate", href: "/sales/estimates/new", group: "Create", keywords: "quote" },
    { label: "New sales receipt", href: "/sales/receipts/new", group: "Create" },
    { label: "New credit note", href: "/sales/credits/new", group: "Create", keywords: "refund" },
    { label: "New purchase order", href: "/expenses/purchase-orders/new", group: "Create", keywords: "po" },
    { label: "Budget vs actual", href: "/reports/budget-vs-actual", group: "Reports", keywords: "plan forecast" },
    { label: "Profit and loss by class", href: "/reports/pl-by-class", group: "Reports", keywords: "department segment" },
    { label: "Profit and loss by location", href: "/reports/pl-by-location", group: "Reports", keywords: "branch site" },
    { label: "Inventory valuation", href: "/reports/inventory-valuation", group: "Reports", keywords: "stock value" },
    { label: "Sales by product", href: "/reports/sales-by-item", group: "Reports", keywords: "items revenue" },
    { label: "Classes and locations", href: "/settings/tracking", group: "Settings", keywords: "tags departments branches" },
    { label: "Currencies and exchange rates", href: "/settings/currencies", group: "Settings", keywords: "fx foreign multi-currency" },
    { label: "Budgets", href: "/settings/budgets", group: "Settings", keywords: "plan forecast" },
    { label: "Email settings and log", href: "/settings/email", group: "Settings", keywords: "send invoices resend postmark smtp" },
    { label: "Two-step login", href: "/settings/security", group: "Settings", keywords: "2fa mfa authenticator security totp" },
    { label: "Import customers, vendors or products", href: "/settings/import", group: "Settings", keywords: "csv upload spreadsheet" },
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
      { label: "New project", href: "/projects/new", group: "Create" },
      { label: "Log time", href: "/time", group: "Create", keywords: "hours timesheet" },
    ] : []),
    ...(ctx.can("accounts.manage") ? [{ label: "New account", href: "/accounts/new", group: "Create" }] : []),
  ];
  return (
    <>
      <AppShell
        hidden={hidden}
        header={
          <>
            <PaletteButton />
            <div className="ml-auto flex min-w-0 items-center gap-3 md:gap-4">
              <Link href="/companies" className="truncate font-semibold hover:text-brand-text" title="Switch company">
                {ctx.company.name}
              </Link>
              <span className="hidden text-muted md:inline">·</span>
              <span className="hidden text-muted md:inline">{ctx.user.name}</span>
              <form action={logoutAction}>
                <button className="pn-btn pn-btn-ghost pn-btn-sm">Log out</button>
              </form>
            </div>
          </>
        }
      >
        {children}
      </AppShell>
      <CommandPalette commands={commands} />
    </>
  );
}
