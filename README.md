# Paynora

Calm, precise cloud accounting for small and growing businesses.

![Paynora dashboard](docs/screenshots/dashboard.png)

- [Roadmap (4 parts)](docs/ROADMAP.md)
- [Brand and design system](docs/BRAND.md)
- [Reference requirements spec](docs/reference/quickbooks-online-srs.md)

## Status: Part 1 (foundation and core ledger)

| Area | What works |
|---|---|
| Accounts and login | Sign up, log in, log out. Passwords hashed with bcrypt; sessions in the database (only a SHA-256 of the cookie token is stored); login throttling; timing-safe login checks |
| Companies | Setup wizard (industry, currency, fiscal year, country, tax ID); one user can belong to many companies; company switcher |
| Team and roles | Owner, Admin, Accountant, Standard, Read-only with per-module permissions; invite by email; change roles; remove members; a company can never be left without an owner |
| Ledger engine | Double-entry posting; integer cents (no floating point); gap-free entry numbers even under concurrent posting; reversing entries instead of edits; lock date ("close the books") |
| Database guarantees | Postgres itself refuses unbalanced entries, entries with fewer than two lines, negative amounts or a line with both a debit and a credit, and refuses any edit to a posted line |
| Chart of accounts | Industry templates, create, edit, one level of sub-accounts, make inactive (zero balance only), per-account register with running balance |
| Journal entries | Multi-line entry form with a live "balanced / off by" check; search and date filters; entry detail with history; one-click undo by reversal |
| Reports | Profit and loss, balance sheet (with prior-year retained earnings and current-year profit), trial balance; drill-down to accounts |
| Audit log | Every change: who, when, and before/after values. Filter by record type and user |
| UX | ⌘K command palette, dark mode (follows the OS), Merriweather headings + Inter, tabular amounts |

## Status: Part 2 (sales and expenses)

| Area | What works |
|---|---|
| Customers and vendors | Contact details, payment terms (or the company default), open balance, history of invoices, payments, bills and expenses |
| Products and services | Price, income account, optional cost and expense account, taxable by default |
| Sales tax | Rates in basis points, each posting to a liability account; tax owed now and collected in a period |
| Invoices | Numbered per company (INV-1001…), lines from products or straight to an income account, per-line tax, due date from terms, live totals, print / save as PDF view, void (when unpaid) |
| Payments received | Split one payment across several invoices; deposit to a bank or cash account; over-payment refused (also under concurrent saves); void reopens the invoices |
| Bills and bill payments | Bills by category, due dates, pay several bills at once from bank, cash or credit card, void |
| Expenses | Paid-on-the-spot spending (card, cash, bank) split across categories |
| Posting | Every document posts exactly one journal entry in the same transaction; voiding posts a reversal. Document entries can't be reversed from the journal, so the two never drift apart |
| Reports | Receivables aging and payables aging (current, 1–30, 31–60, 61–90, over 90 days) |

## Status: Part 3 (banking and reports)

| Area | What works |
|---|---|
| Statement import | CSV (any column layout, one amount column or separate in/out, day/month order detected), OFX and QFX. Preview before importing; lines already imported are skipped |
| Review | Each line waits in For review with a suggested payee and category. Add it (posts one journal entry), match it to a payment, bill payment, expense or transfer already in the books, exclude it, or undo later. Add many at once |
| Categorisation | Suggestions come from your rules, then from how you categorised that payee before, then from known merchant keywords. Your own pick is never overwritten |
| Rules | Description contains, money in/out, amount range, one account or all; set the category and payee, optionally add automatically |
| Reconciliation | Statement date and ending balance, tick cleared lines, live difference; finish only at zero. History, and undo of the latest one |
| Receipts | Upload JPEG, PNG, WebP, HEIC, GIF or PDF (up to 5 MB); turn one into an expense or attach it to a bank line |
| Reports | Profit and loss (by month or quarter too), balance sheet, cash flow (checked against the change in cash), general ledger, trial balance, sales by customer, expenses by vendor, AR and AP aging. Every report downloads as CSV, prints to PDF and saves as a custom report with a rolling period |

Not in this part: live bank connections (they need a provider such as Plaid and its keys; statements are
imported instead), categorisation by an AI model (suggestions are rule- and history-based), and reading
receipts automatically (vendor, date and amount are typed in).

## Status: Part 4 (payroll and platform)

| Area | What works |
|---|---|
| Payroll | Employees on salary or by the hour; weekly, every two weeks, twice a month or monthly. Taxes and deductions as percentages of gross pay, with optional yearly wage caps. Preview a pay run, then run it: one journal entry (wages and employer taxes against payroll liabilities and the bank). Printable pay stubs with year-to-date. Record payments of payroll liabilities. Void. Only owners, admins and accountants see pay |
| Projects | Per customer or internal, with billing rate and budget. Tag invoices, bills and expenses to a project; see income, costs, estimated labour and profit |
| Time tracking | Weekly view; log hours for yourself or an employee against a customer, project and service, billable or not. Turn unbilled time into an invoice (freed again if the invoice is voided) |
| Public API | `/api/v1` for company, accounts, customers, vendors, invoices, bills, expenses, journal entries, projects, time and reports. Keys shown once and stored hashed, read-only or read and write, per-key rate limit, cursor paging. Reference in Settings → API keys |
| Webhooks | Any change in the audit log can be sent to your endpoints as a signed (HMAC-SHA256) JSON POST. Written to an outbox in the same transaction, sent after the response, retried with backoff up to five times; test events and a delivery log |
| Phones | Menu drawer and full-width pages on small screens; installable from the browser (home-screen icon, opens like an app); camera upload for receipts |
| Reports | Project profitability and payroll summary join the report list (CSV, print, save) |

Not in this part: Paynora doesn't know any country's tax tables or file payroll or sales tax returns (you
enter the rates; check them with your accountant), it doesn't pay employees by direct deposit (record the
pay run, then pay from your bank), and there are no native iOS or Android apps (the web app installs to
the home screen instead). Webhook retries happen when later events are sent or when the webhook's page is
opened; there is no background scheduler yet. The API rate limit is counted per server instance.

Still to come in Part 1: passkeys and Google sign-in, password reset by email,
and sending invite emails (invites already work: the person joins automatically when they sign up with
the invited address).

## Status: Part 5 (books and controls)

| Area | What works |
|---|---|
| Sales documents | Estimates (accept, decline, turn into an invoice), sales receipts for cash sales, credit notes (apply to invoices or refund), customer statements, late fees on overdue invoices. Every document prints or saves as PDF |
| Purchases | Purchase orders (turn into a bill, close or reopen) and vendor credits (apply to bills or record a refund) |
| Recurring | Recurring invoices, bills and journal entries every N days, weeks, months or years, with an end date or a count. An hourly scheduled function creates what is due and catches up missed runs. A template that fails is paused and shown on the dashboard |
| Classes, locations, budgets | Tag lines on any document or journal entry. Profit and loss by class or by location. Monthly budgets for the whole company or one class or location, with Budget vs actual |
| Inventory | Stock-tracked products with moving average cost. Sales post cost of goods sold, bills add stock, and recounts or adjustments are posted. Reorder points, plus a low-stock warning on the dashboard. Inventory valuation report checked against the ledger |
| Multiple currencies | Customers and vendors can use their own currency. Invoices, bills, payments and credits are in that currency at a rate you type or keep in Settings → Currencies. The ledger stays in your home currency, and exchange gains or losses post on payment |
| Fixed assets | Asset register; straight-line monthly depreciation posted in one entry, catching up missed months (the latest run can be undone); sell or scrap an asset with the gain or loss posted |
| Two-step login | Authenticator app (TOTP) with a QR code and 10 one-time recovery codes; turning it off needs a current code; 5 tries per sign-in |
| Imports | Customers, vendors and products from CSV, with column matching and every row checked first. Duplicates are skipped, never overwritten |
| Reports and mileage | 14 new reports: P&L by class or location, budget vs actual, sales by product, inventory valuation, open invoices, unpaid bills, customer and vendor balances, open purchase orders, estimates, transaction list, fixed asset register and mileage log. Mileage log with a standard rate per mile or km |

Settings for production (Netlify → Site configuration → Environment variables):

- `CRON_SECRET`: any long random string. The hourly function `netlify/functions/scheduled-run.mjs` uses it to
  call `/api/cron/run`. Without it, recurring templates run only when someone presses "Run due templates now".
- `TWO_FACTOR_KEY`: any long random string (16+ characters). Authenticator secrets are encrypted with it.
  Without it they are stored unencrypted. Don't change it once people have turned two-step login on, or their
  codes stop working.

Not in this part:

- There is no month-end revaluation of open foreign balances; the gain or loss is booked when payment arrives.
- Bank accounts, sales receipts and expenses are in your home currency only.
- Vendor credits don't take stock back out.

## Status: Part 6 (sending and sharing)

| Area | What works |
|---|---|
| Email | Email an invoice (with a note), send a reminder or overdue reminder, email a statement, invites to the team. Every message is kept in Settings → Email with its status, and replies go to the company's reply-to address. With no provider set, nothing is sent: the message is logged and the screen hands you the link to pass on yourself |
| Customer link | Each customer can have a private link (no login) to their invoices, balance and a 12-month statement, with print or save as PDF. Make a new link or turn it off at any time; the old one stops working. Emailed invoices link to it |
| Attachments | Attach PDFs, photos, Word, Excel, CSV or zip files (5 MB each, 20 per document) to invoices, estimates, sales receipts, credit notes, bills, expenses, purchase orders, vendor credits and journal entries. Only images and PDFs open in the browser; the rest download, all sandboxed |
| Password reset | "Forgot password?" emails a one-time link (1 hour) once email is set up. Until then, an owner or admin can make a reset link for a team member in Settings → Team (only for people in no other company). Resetting signs the person out everywhere |
| Daily exchange rates | "Get today's rates now" or "Update every day" in Settings → Currencies. Rates come from the European Central Bank reference rates (via Frankfurter) where published, otherwise from the open Exchange Rate API (attributed on the page). A rate you typed for the same day is never replaced |
| Two-step login | Each authenticator code works only once, so a code seen over someone's shoulder can't be reused |

Settings for production, to turn email on (Netlify → Site configuration → Environment variables):

- `EMAIL_FROM`: the sender address, on a domain verified with your provider, e.g. `billing@yourdomain.com`.
  Messages go out as "Company name via Paynora <that address>".
- Either `RESEND_API_KEY` ([Resend](https://resend.com)) or `POSTMARK_SERVER_TOKEN` ([Postmark](https://postmarkapp.com)).
  Mark it as secret. Use Settings → Email → "Send a test" to check it.
- `APP_URL` (optional): the address used in links, e.g. `https://paynora-erp.netlify.app`. Netlify's `URL` is used if it isn't set.

Not in this part:

- Customers can't pay online from their link yet; it shows what they owe and how to reach you.
- Bounces and opens aren't tracked; the log shows whether the provider accepted the message.
- Emails are plain, with no PDF attached; the customer link has the printable invoice.
- Attachments are stored in the database, like receipts, which suits small files but not large archives.

## Status: Part 7 (selling and inventory)

| Area | What works |
|---|---|
| Sales channels | Inventory → Sales channels: add the places you sell (eBay, Facebook, Amazon, a shop, a car boot…) with a colour, a usual fee (percent plus a fixed amount) and where the money goes: a bank account, or an "Owed by <channel>" account while the platform holds it. Reorder, hide, or delete a channel that was never sold on. Each channel becomes a tick box on every item and a card on the dashboard |
| Item details | Name, nicknames (search words), SKU, barcode, category, brand, condition, cost, retail price, sale price, lowest price, location (shelf or bin), supplier, purchase date, notes, reorder point, a reservation, and photos. One-of-a-kind items and items with a quantity both work: quantity defaults to 1. Opening stock is booked against Opening balance equity, or as paid from a bank, cash or card account |
| Inventory page | Cards for items and units, stock value at cost and at asking price (with expected profit), listed vs not listed, sold this month vs last month, and low stock. Alerts for not listed, slow movers (60+ days), missing photo/price/location, sold below the lowest price, and reserved. One search box covers every text field. Filters by status and channel, and bulk actions on ticked items (list, unlist, set price, move location, archive, restore) |
| Mark as sold | Channel, date and time, quantity, a price each (total = each × quantity) or one bundle price for the lot, fees (blank uses the channel's fee on price plus shipping), shipping charged and paid, where the money went, buyer, order number and note. A live preview shows the total, fees, cost of goods and profit with the same arithmetic the server uses, and flags quantities above stock, prices below the lowest price and loss-making sales. It posts the entry (sales, shipping income, selling fees, shipping costs, cost of goods) and shows the profit. Selling under the lowest price warns. Undo reverses the entry and puts the stock back |
| Sold tab | Every sale with filters (channel, dates, below lowest price, undone), totals, and CSV export |
| Removing | Archive (keeps history), write off (lost, damaged, donated… posted as a loss), or delete an item that was never sold or used on a document |
| CSV | Import with column matching, every row checked first, skip or update existing items (matched by SKU, then name), opening stock or paid from an account, and new channels added from the file. Download an example, and export in the same columns |
| Dashboard | A card per channel: sales, items sold, profit after fees and shipping, fees, listed now, average days to sell, a 30-day trend and the change vs the period before. Date range picker, a channel comparison chart, the best channel, and money still owed by platforms. Hide, show and reorder the cards |
| Reports | Inventory → Reports: profit by channel (with fee percentage), sales by category, aged stock and slow movers, time to sell, and stock by location |

Not in this part:

- No marketplace connections: listings and sales are entered here, not pulled from eBay or Amazon.
- Mark as sold doesn't charge sales tax; use an invoice or sales receipt for a taxable sale.
- Hidden dashboard cards are remembered per browser.

## Run it locally

Requirements: Node 20+, PostgreSQL 14+.

```bash
npm install
```

```bash
cp .env.example .env   # then set DATABASE_URL
```

```bash
npx prisma migrate deploy
```

```bash
npm run db:seed        # optional demo data: demo@paynora.app / PaynoraDemo2026
```

```bash
npm run dev            # http://localhost:3000
```

## Tests

```bash
npm test               # unit + database tests (needs a paynora_test database, see vitest.config.ts)
```

```bash
npm run build && npm start   # then, in another terminal:
```

```bash
BASE_URL=http://localhost:3000 npm run test:e2e   # browser walkthrough of the whole Part 1 flow
BASE_URL=http://localhost:3000 node e2e/sales.cjs  # Part 2: invoice, payment, bill, expense, aging, voids
BASE_URL=http://localhost:3000 node e2e/banking.cjs  # Part 3: import, review, rules, reconcile, receipts, reports
# Part 4: payroll, projects, time, API, webhooks, phones. Start the app with WEBHOOKS_ALLOW_PRIVATE=1 first.
BASE_URL=http://localhost:3000 node e2e/platform.cjs
BASE_URL=http://localhost:3000 node e2e/part5.cjs  # Part 5: documents, stock, FX, recurring, budgets, assets, 2FA, import
BASE_URL=http://localhost:3000 node e2e/part6.cjs  # Part 6: email log, customer link, attachments, reset links, daily rates
BASE_URL=http://localhost:3000 node e2e/part7.cjs  # Part 7: channels, items, mark as sold, undo, CSV, dashboard cards, reports
```

## Project layout

```
prisma/schema.prisma        data model (money is BigInt cents)
prisma/migrations/          includes the ledger-integrity triggers
src/lib/ledger/             validation, posting, reversal, balances, reports, chart templates
src/lib/auth.ts             sessions, current company, permission checks
src/lib/team.ts             company settings, lock date, invites and roles
src/lib/documents/          invoices, payments, bills, expenses: pure maths (calc.ts) and posting (service.ts)
src/lib/banking/            statement parsing, suggestions, review, rules, reconciliation
src/lib/receipts/           receipt storage and expenses from receipts
src/lib/reports/            report builder, periods, CSV
src/lib/payroll/            pay maths (calc.ts) and pay runs (service.ts)
src/lib/projects/           projects, time tracking, billing time, profitability
src/lib/integrations/       API keys, /api/v1 plumbing and resources, webhooks
src/app/api/v1/             public API routes
src/app/(auth)/             login and sign-up
src/app/(app)/              the signed-in app (dashboard, sales, expenses, taxes, accounts, journal, reports, audit, settings)
tests/                      Vitest unit and database tests
e2e/*.cjs                   Playwright end-to-end walkthroughs
```

## Deploying to Netlify

The site runs on Netlify, with Postgres hosted on [Neon](https://neon.tech).

1. Create a free Neon project.
2. In Netlify (Project configuration → Environment variables), set either `DATABASE_URL` to Neon's **direct** connection string (not the pooled one), or `PGHOST`, `PGUSER`, `PGPASSWORD` and `PGDATABASE`. Mark the password as secret. `scripts/database-url.mjs` builds the URL from the `PG*` variables when `DATABASE_URL` is not set.
   Never set `WEBHOOKS_ALLOW_PRIVATE` on a live site: it lets webhooks reach private network addresses and is only for local testing.
3. Every Netlify build runs `prisma migrate deploy` before `next build`, so the schema and the ledger balance triggers are applied automatically. Deploy previews currently share the same database.
