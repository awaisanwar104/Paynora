# Paynora — Product Roadmap (4 Parts)

Paynora is a cloud accounting platform for small and mid-sized businesses.
The feature scope is based on the reference specification in
[`reference/quickbooks-online-srs.md`](reference/quickbooks-online-srs.md), a requirements
spec written from QuickBooks Online's public product surface. Paynora is our own product:
its name, brand, visual design, code and UX are all our own. We copy no QuickBooks
code, assets, logos, text or trade dress. We match the feature set, then go beyond it.

Brand and design system: see [`BRAND.md`](BRAND.md).

---

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Web app | Next.js (App Router) + TypeScript | One codebase for UI and API, server components, fast |
| Styling | Tailwind CSS + our own component library | Fast to build, easy to theme with Paynora tokens |
| Database | PostgreSQL | ACID transactions are essential for a ledger |
| ORM | Prisma | Type-safe schema and migrations |
| Auth | Auth.js (email + Google + passkeys), TOTP 2FA | Secure by default |
| Money | Integer minor units (cents) + ISO-4217 currency codes | No floating-point rounding errors |
| Jobs | Background worker (BullMQ / Redis) | Bank sync, recurring invoices, emails |
| Files | S3-compatible storage | Receipts, attachments, PDFs |
| Mobile | PWA first, React Native later | Ships mobile in Part 4 without a second codebase |
| Tests | Vitest (ledger engine) + Playwright (end to end) | The ledger must be provably correct |

---

## Part 1: Foundation and core ledger (built, see README for status)

The base everything else stands on.

- Project setup, CI, linting, test harness, Paynora design system (tokens, components, app shell)
- Auth: sign-up, login, 2FA, password reset, sessions
- Multi-company ("workspaces"): one user can own or join many companies
- Users and roles: Owner, Admin, Standard, Accountant, Read-only, with per-module permissions
- Company setup wizard: name, industry, currency, fiscal year, tax ID, logo
- **Double-entry ledger engine**: every transaction posts balanced journal lines; immutable
  history; enforced debits = credits
- Chart of Accounts: default templates by industry; create, edit, merge, deactivate; sub-accounts
- Manual journal entries, account registers, running balances
- Audit log: who changed what, when, before and after values
- Dashboard shell with the first live widgets (cash, P&L snapshot)

**Done when:** a user can sign up, set up a company, invite a teammate, post journal entries
and see correct account balances and a trial balance.

## Part 2: Money in and money out (Sales + Expenses)

- Customers (contacts, billing/shipping, terms, credit limit, statements)
- Products and services (service, non-inventory and inventory items; basic stock tracking)
- Invoices (full form, line items, discounts, tax, deposits, attachments, branded PDF, email)
- Estimates/quotes → convert to invoice; recurring invoices; credit notes; refunds
- Receive payments, apply to invoices, partial payments, overpayment credits
- Payment links and online payments (Stripe first)
- Vendors, expenses, checks, bills, pay bills, purchase orders → bills
- Sales tax and VAT/GST: rates, groups, tax on lines, liability tracking
- Multi-currency with exchange-rate gains and losses (in every plan)

**Done when:** a business can bill customers, get paid, record and pay bills, and every
document posts correctly to the ledger.

## Part 3: Banking, reconciliation and reports

- Bank and card accounts; import CSV/OFX/QFX; live bank feeds via an aggregator (Plaid and others)
- "For review" inbox: match, categorize, split, transfer, exclude
- Bank rules plus **AI auto-categorization** that learns from the user's history
- Receipt capture with OCR → expense or bill, auto-matched to bank lines
- Reconcile screen with difference tracking, history and undo
- Tags and classes/locations for segment reporting
- Reports: P&L, Balance Sheet, Cash Flow, Trial Balance, General Ledger, AR/AP aging,
  sales and expense by customer/vendor/item, tax liability
- Report viewer: date ranges, compare periods, filters, drill-down to transactions, export to
  PDF/Excel/CSV, saved custom reports, scheduled email delivery
- Live dashboard widgets; close the books with a lock date and password

**Done when:** a bookkeeper can reconcile a month end to end and produce accurate financial
statements.

## Part 4: Payroll, projects, platform and mobile

- Projects with profitability; time tracking (timer, timesheets); mileage
- Payroll (one region first): employees, pay schedules, run payroll, payslips, contractor
  payments, tax/filing summaries, 1099-style year-end forms
- Tax center (sales tax / VAT returns prepared from the ledger)
- Accountant hub: accountant invites, multi-client view, review tools
- Public REST API + webhooks + OAuth apps (developer portal)
- Integrations: Stripe, PayPal, Shopify, Gmail/Outlook, Zapier
- Mobile PWA: dashboard, invoices, receipt snap, mileage, approvals; offline drafts
- Hardening: performance budgets, security review, backups and point-in-time restore,
  i18n/localization, accessibility (WCAG 2.2 AA)

**Done when:** Paynora covers the reference feature set end to end and is ready for beta users.

---

## Where Paynora beats QuickBooks

These are built in from Part 1, not bolted on later.

1. **Speed**: sub-second navigation, a ⌘K command palette and keyboard shortcuts everywhere.
2. **Undo**: every transaction change is versioned and can be restored from the audit log.
3. **AI bookkeeping**: auto-categorization, anomaly and duplicate detection, and
   plain-language questions ("What did we spend on software in Q3?").
4. **Fair plans**: multi-currency, classes and more users on every plan, not locked behind
   the top tiers.
5. **Real-time collaboration**: see who is editing, comment on any transaction, mention teammates.
6. **Clean, modern UI**: a calmer layout, dark mode and a responsive design that works on any screen.
7. **Transparent ledger**: every document shows its journal lines with one click.
8. **Open by default**: full export of your data any time, plus a complete public API.
