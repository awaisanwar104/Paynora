# Software Requirements Specification — QuickBooks Online

2026-12-04 · Awais

**Document type:** Software Requirements Specification (SRS) **Subject:** QuickBooks Online (quickbooks.intuit.com) — accounting SaaS platform by Intuit Inc. **Format:** IEEE 830-style SRS, expanded with per-module screen & option inventory **Prepared by:** Build Your Vision

> **Scope note:** This SRS reverse-specifies the publicly observable requirements of QuickBooks Online (QBO) based on Intuit's public product documentation and the live quickbooks.intuit.com product surface. It is not an Intuit document and does not expose internal Intuit designs. It is intended as a reference spec for teams building similar accounting software, integrating with QuickBooks, or evaluating QuickBooks against alternatives.
>

---

## 1. Introduction

This Software Requirements Specification describes the functional and non-functional requirements of QuickBooks Online (QBO), Intuit's cloud accounting platform at quickbooks.intuit.com, at the level needed to re-implement, integrate with, or evaluate the product.

### 1.1 Purpose

The document captures what QBO does, module by module and screen by screen, as a single reference for product managers, engineers, QA, auditors, and integrators. It is scoped to the live web application and official mobile apps, with notes for QuickBooks Desktop where behavior diverges.

### 1.2 Scope

In scope: all primary user-facing modules of QBO (Dashboard, Banking, Sales, Expenses, Projects, Payroll, Reports, Taxes, Accounting, My Accountant, Apps, Commerce, Settings), the iOS and Android companion apps, and the public QuickBooks Online REST API surface that mirrors them.

Out of scope: QuickBooks Enterprise Desktop internals, TurboTax, Credit Karma, Mailchimp, and Intuit's internal service architecture.

### 1.3 Intended Audience

- Product and engineering teams building or integrating with QBO
- QA and audit teams validating accounting behavior
- Partners and ISVs on the QuickBooks App Store
- Accountants and bookkeepers acting as super-users

### 1.4 Definitions, Acronyms, Abbreviations

| Term | Meaning |
|---|---|
| QBO | QuickBooks Online |
| QBSE | QuickBooks Self-Employed |
| COA | Chart of Accounts |
| SKU | Stock Keeping Unit |
| A/R | Accounts Receivable |
| A/P | Accounts Payable |
| GL | General Ledger |
| JE | Journal Entry |
| 1099 | US contractor tax form |
| W-2 | US employee tax form |
| MTD | Making Tax Digital (UK HMRC) |
| VAT | Value Added Tax |
| ACH | Automated Clearing House (US bank transfer) |
| OFX | Open Financial Exchange format |
| OAuth 2.0 | Authorization framework used by Intuit APIs |

### 1.5 References

- Intuit QuickBooks Online product pages (quickbooks.intuit.com)
- Intuit Developer documentation (developer.intuit.com)
- Intuit security and compliance statements (SOC 2 Type II, PCI DSS, GDPR)
- IEEE 830-1998 — Recommended Practice for Software Requirements Specifications

### 1.6 Overview

Sections 2–4 cover the product at a system level: editions, architecture, and external interfaces. Sections 5–16 enumerate the functional requirements by module, listing each screen, its purpose, primary actions, fields, and validation. Section 17 covers non-functional requirements. Sections 18–20 describe the data model, external integrations, and appendices.

## 2. Overall Description

### 2.1 Product Perspective

QBO is a multi-tenant SaaS accounting system delivered through a browser and native mobile apps. Each company file ("realm") is an isolated accounting ledger with its own COA, transactions, users, and subscription. Users may belong to multiple realms via a single Intuit account identity.

QBO sits at the center of an Intuit financial ecosystem that includes QuickBooks Payments, QuickBooks Payroll, QuickBooks Time (ex-TSheets), QuickBooks Commerce (ex-TradeGecko), QuickBooks Capital, Intuit Assist (AI), Mailchimp, TurboTax, and the QuickBooks App Store.

### 2.2 Product Functions (summary)

- Record financial transactions against a double-entry ledger
- Manage customers, vendors, items, employees
- Create and send invoices, estimates, sales receipts, payment links
- Accept online payments (card, ACH, Apple Pay, PayPal, Venmo)
- Record and categorize expenses, bills, purchase orders
- Connect and reconcile bank and credit-card accounts via bank feeds
- Run payroll, pay contractors, file payroll taxes (US/UK/CA/AU)
- Track sales tax / VAT / GST and file returns
- Track projects, time, mileage, inventory
- Produce financial and management reports
- Collaborate with accountants and team members
- Expose an OAuth 2.0 REST API for third-party integrations

### 2.3 User Classes and Characteristics

| User class | Typical role | Access |
|---|---|---|
| Primary Admin | Owner | Full access, billing, close company |
| Company Admin | Co-owner / controller | Full access except transfer of primary admin |
| Standard User (Full) | Bookkeeper | All accounting + customers/vendors |
| Standard User (Limited) | Clerk | Customers only, or Vendors only |
| Standard User (None) | Time tracker | Time entry only |
| Reports Only (Plus/Advanced) | Analyst | Read-only reports |
| Time Tracking Only | Employee / contractor | Time entry only |
| Accountant User | External CPA | Full access + accountant tools |
| Custom Roles (Advanced) | Any | Admin-defined permission set |
| Payroll Admin | HR | Payroll module only |

### 2.4 Operating Environment

- **Clients:** latest two major versions of Chrome, Edge, Firefox, Safari; iOS 15+; Android 9+.
- **Screen:** responsive from 1024px up; mobile web supported but app preferred below 768px.
- **Backend:** Intuit cloud (AWS-hosted US regions, with UK/EU/AU/CA data residency for localized editions).
- **Network:** HTTPS/TLS 1.2+ required; bank feeds via OFX, FDX, or aggregator APIs (Finicity, Plaid, Yodlee).

### 2.5 Design and Implementation Constraints

- Must enforce double-entry bookkeeping invariants on every write.
- Must preserve immutable audit trail of all financial transactions.
- Must comply with regional tax authority filing formats (IRS, HMRC MTD, ATO STP, CRA).
- Must be PCI DSS compliant for stored card data.
- Must honor Intuit's data-residency commitments per region.
- Must support closing-the-books lockdowns with password override.

### 2.6 Assumptions and Dependencies

- Users have an active Intuit account.
- Banks and card issuers support one of the bank-feed protocols.
- Email delivery (invoice sending) depends on third-party ESPs.
- Payment processing depends on Intuit Merchant Services (QuickBooks Payments).
- Payroll tax filing depends on jurisdiction-specific e-file gateways.

## 3. System Architecture & Editions

### 3.1 Editions (US pricing tier, feature gates)

| Edition | Users | Core features | Key gates |
|---|---|---|---|
| Simple Start | 1 + 2 accountant | Income/expense, invoicing, mileage, receipts, cash flow, sales tax, 1099 contractors, estimates | No bills, no multi-user, no inventory, no classes/locations |
| Essentials | 3 + 2 accountant | All of Simple Start + Bills, bill pay, multi-currency, time tracking | No inventory, no projects, no classes/locations |
| Plus | 5 + 2 accountant | All of Essentials + Inventory, Projects, Classes, Locations, Budgets | No custom roles, no batch invoicing |
| Advanced | 25 + 3 accountant | All of Plus + Custom roles, Batch invoicing, Workflow automation, DocuSign, Fathom reports, dedicated support, Spreadsheet Sync, Revenue Recognition | Highest tier |
| Self-Employed | 1 | Mileage, Schedule C tax estimate, invoice, receipt capture | Separate codebase; does not upgrade in place to QBO |
| Solopreneur | 1 | Replacement for QBSE; personal–business split, estimated taxes | Limited COA |

### 3.2 Localized editions

QBO ships region-specific SKUs with jurisdictional accounting rules, tax engines, and bank-feed providers for US, Canada, UK, Ireland, Australia, India, South Africa, Singapore, and a global edition. Payroll availability is a separate add-on per region.

### 3.3 High-level architecture

- **Presentation:** React-based SPA served from CDN; mobile apps are native Swift / Kotlin with shared GraphQL/REST backends.
- **API gateway:** OAuth 2.0 (Intuit Developer), rate-limited (500 req/min/realm baseline), minor-version pinned.
- **Services:** per-domain microservices (Ledger, Invoicing, Bills, Payments, Payroll, Reports, Banking, Tax) communicating over internal async events.
- **Ledger store:** append-only double-entry ledger per realm with ACID guarantees; derived balance caches rebuild from the ledger.
- **Banking:** connector mesh (Finicity primary, Plaid/Yodlee fallback, direct OFX for some banks).
- **Search:** per-realm indexed store for transactions, contacts, items, attachments.
- **Object store:** attachments, receipts, exported PDFs; receipt OCR via Intuit AI.
- **Jobs:** recurring transactions, scheduled reports, bank-feed sync, payroll runs, e-filing — orchestrated as jobs with retries and alerting.
- **Identity:** single Intuit Account across QBO / TurboTax / Mint-successors; MFA via SMS, authenticator, hardware key.
- **Audit log:** every write event recorded with actor, timestamp, before/after values; retention indefinite within the realm's life.

### 3.4 Realm (company file) model

Each subscription creates one realm. A realm owns:

- Company profile and settings
- Chart of Accounts
- Users and their roles
- All transactions (invoices, bills, journal entries, payments, transfers)
- Lists (customers, vendors, items, employees, classes, locations)
- Attachments and audit log

Realms are isolated; cross-realm reporting exists only inside QuickBooks Online Accountant (QBOA) for firms.

## 4. External Interfaces

### 4.1 User interface

- **Global shell** with left navigation panel, top utility bar (search, help, Intuit Assist, settings gear, notifications, user menu), company switcher (for users in multiple realms), and main content area.
- **Left nav modules (desktop):** Bookmarks, Dashboard, Banking, Sales, Customers & leads, Expenses, Projects, Payroll, Time, Reports, Taxes, Mileage, Accounting, My Accountant, Apps, Commerce, Live Expert Assisted (paid tier).
- **Top bar actions:** global search, help (contextual Q&A + Intuit Assist), + New (quick-create transactions), notifications, gear menu (settings), profile.
- **Responsive breakpoints:** desktop ≥ 1200px, tablet 768–1199px, mobile ≤ 767px (companion app preferred).
- **Accessibility:** WCAG 2.1 AA target — keyboard nav, ARIA landmarks, screen-reader labels, high-contrast themes, reduced-motion support.

### 4.2 Hardware interfaces

- Receipt capture via device camera (mobile) or uploaded image/PDF; OCR server-side.
- Barcode scanner support in Inventory (Plus/Advanced) via mobile camera.
- Card readers (QuickBooks GoPayment) via Bluetooth or Lightning/USB.
- Printing: HTML-to-print and PDF export for invoices, checks, 1099s, W-2s.

### 4.3 Software interfaces

- **Bank feeds:** Finicity, Plaid, Yodlee, direct OFX, MX; WebConnect manual .qbo/.ofx/.qfx/.csv import.
- **Payments:** QuickBooks Payments gateway (cards, ACH), Apple Pay, Google Pay, PayPal, Venmo.
- **Payroll:** internal payroll engine + jurisdiction e-file endpoints.
- **Email:** transactional email via Intuit's ESP; DKIM/SPF signed as noreply@quickbooks.intuit.com by default; custom From address with domain verification (Advanced).
- **Calendar:** ICS feeds for due invoices/bills.
- **Storage:** Intuit-managed S3-equivalent for attachments; integrations with Google Drive, Dropbox, OneDrive via app connectors.

### 4.4 Communications interfaces

- **HTTPS/TLS 1.2+** mandatory for all client–server traffic.
- **WebSocket** channels for live notifications (new bank feed matches, @mentions, job completion).
- **Webhooks** (QuickBooks API) for third-party apps subscribing to entity change events.
- **Email/SMS** for invoice delivery, payment reminders, MFA, security alerts.

### 4.5 Public APIs

- **QuickBooks Online REST API** — OAuth 2.0 + OpenID Connect, minor-version pinned, per-entity CRUD on 60+ resources (Account, Invoice, Bill, Customer, Vendor, Item, Payment, Employee, TimeActivity, JournalEntry, PurchaseOrder, Transfer, TaxAgency, etc.).
- **Payments API** — tokenized card capture, charges, refunds, eChecks.
- **Payroll API** — limited partner access.
- **Webhooks API** — event subscriptions per realm.
- **Reporting API** — run and parameterize standard reports.
- **Batch API** — up to 30 operations per call.
- **Change Data Capture (CDC)** — incremental sync endpoint.

## 5. Functional Requirements — Dashboard

### 5.1 Purpose

The Dashboard is the landing screen after login. It gives an at-a-glance snapshot of business health and quick entry points for the most frequent actions.

### 5.2 Screens and widgets

| Widget / zone | Purpose | Key actions |
|---|---|---|
| Setup checklist (new realms) | Guided onboarding steps | Mark done, dismiss, resume |
| Business overview (default) | KPI cards — cash flow, profit/loss, invoices, expenses, sales, bank balances | Change date range, drill through |
| Get things done (alt layout) | Task-oriented quick actions | Create invoice, record expense, review transactions |
| Invoices tile | Unpaid, overdue, paid in last 30 days | Click to filter Sales > Invoices |
| Expenses tile | Donut by category over a range | Click to filter Expenses |
| Profit and loss tile | Net income over a range | Change range, open P&L |
| Sales tile | Gross sales over a range | Change range, open Sales report |
| Bank accounts tile | Each connected account with QBO balance vs bank balance and “To review” count | Click into Banking |
| Cash flow planner (Plus/Advanced) | 24-month projection | Add a planned event |
| Intuit Assist | AI side panel | Ask about numbers, draft invoices, summarize |
| Shortcuts | User-pinned actions | Pin/unpin |

### 5.3 Options and settings

- **Privacy toggle:** masks all numbers with ••• for screen-sharing.
- **Date range selector per tile:** This month, This quarter, This year, Last month, Last quarter, Last year, Last 30 days, Custom.
- **Layout switch:** Business overview ↔ Get things done.
- **Pin/unpin** any card.
- **Notifications bell:** mentions, review tasks, approvals, system alerts.

### 5.4 Functional requirements

- FR-DB-01: All KPI numbers reflect the user's accounting method (cash or accrual) as set in Account & Settings > Advanced.
- FR-DB-02: Tiles respect user permissions — a Sales-only user does not see expense totals.
- FR-DB-03: Privacy toggle persists per user per device.
- FR-DB-04: Cash flow planner draws on scheduled invoices, bills, recurring transactions, payroll runs, and user-entered events.
- FR-DB-05: All drill-throughs open the corresponding list filtered to the same date range.

## 6. Functional Requirements — Banking

The Banking module connects bank and credit-card feeds, triages incoming transactions, and reconciles QBO accounts to real-world statements.

### 6.1 Sub-navigation

Banking • Receipts • Rules • Tags • Reconcile (under Accounting in some layouts).

### 6.2 Banking screen

| Element | Description |
|---|---|
| Account tiles | One per connected account — name, type, QBO balance, bank balance, last-updated, To Review count |
| Link account | Search 20,000+ supported FIs; OAuth or credential flow |
| Update | Force a refresh of all feeds |
| Upload from file | .qbo / .ofx / .qfx / .csv manual import |
| Three tabs | For review • Categorized • Excluded |
| Columns | Date • Description • Payee • Category or Match • Spent • Received • Action |
| Row actions | Add • Match • Transfer • Find match • Split • Exclude |
| Batch actions | Accept • Modify • Exclude • Update |
| Filters | Date, type (money in/out), description, amount, bank text |

### 6.3 Receipts screen

| Element | Description |
|---|---|
| Upload | Drag-drop or browse; PDFs and images up to ~10 MB |
| Forward by email | Realm-specific inbox (receipts@...quickbooks.com) |
| Capture by mobile | iOS/Android camera upload |
| Review queue | OCR-extracted vendor, date, amount, tax; user confirms/edits |
| Create expense/bill | One-click from a confirmed receipt |

### 6.4 Rules screen

| Element | Description |
|---|---|
| Create rule | Trigger on money-in / money-out / both |
| Conditions | Any of / All of — Description, Bank text, Amount (=, <, >, between) |
| Actions | Set Payee, Category, Class, Location, Tags, Memo, Tax code; split lines by % or $ |
| Auto-add toggle | Skip For-Review queue |
| Priority ordering | Drag to reorder |
| Scope | Specific accounts or all |

### 6.5 Tags screen

- Create tag groups (e.g., Marketing Channel, Event).
- Tags are non-financial labels applied to transactions; multiple tags per transaction.
- Reports: Profit and Loss by Tag Group, Transaction List by Tag.

### 6.6 Reconcile screen

| Step | Behavior |
|---|---|
| Select account | Any bank/credit-card account in COA |
| Enter statement | Beginning balance (auto), ending balance, ending date |
| Match transactions | Checkbox per transaction; running difference display |
| Finish | Must reach $0 difference; override requires admin confirmation + logged adjustment |
| History | PDF of every past reconciliation, with accountant-undo option |

### 6.7 Functional requirements

- FR-BK-01: Bank feeds update at least once every 24 hours per connected account.
- FR-BK-02: Duplicate detection within a configurable window (default 7 days) prevents the same transaction being added twice.
- FR-BK-03: Rules evaluate in priority order; first match wins unless tagged as a splitter.
- FR-BK-04: Reconciliation cannot be finished with a nonzero difference without an explicit “add adjustment” journal entry.
- FR-BK-05: Reconciled transactions receive an “R” flag that blocks edits unless unreconciled first.
- FR-BK-06: Bank feed credentials are stored by the aggregator, not QBO; QBO stores only linkage tokens.

## 7. Functional Requirements — Sales

### 7.1 Sub-navigation

Overview • All sales • Invoices • Estimates • Payment links • Customers • Products & services.

### 7.2 Overview screen

Cards for: estimates (pending), unbilled activity, overdue, open invoices, paid last 30 days. Each card drills to the filtered list.

### 7.3 All sales screen

Unified list of every sales transaction: invoices, sales receipts, estimates, credit memos, refunds, payment links, delayed charges, delayed credits. Columns: Date, Type, No., Customer, Due Date, Balance, Total, Status, Action.

### 7.4 Invoice form (full field inventory)

**Header:** Customer, Email (To/Cc/Bcc), Billing address, Terms, Invoice date, Due date, Invoice no., Shipping (to/from/date/tracking/ship via), Location (Plus+), Class (Plus+), Tags, Crew/Tag (Advanced).

**Line items:** # / Product or Service / Description / Qty / Rate / Amount / Tax / Class. Line types: Service / Inventory / Non-inventory / Bundle / Discount / Sub-total.

**Footer:** Message on invoice, Message on statement, Attachments, Discount (% or $), Deposit, Shipping, Sales tax (per line or summary), Balance due, Online payments toggle (Cards / ACH / Apple Pay / PayPal / Venmo).

**Actions:** Save, Save and send, Save and share link, Save and new, Save and close, Print or Preview, Customize (template), Make recurring, Void, Delete, More → Audit history.

### 7.5 Estimates

Same layout as Invoice minus payment. Status chain: Pending → Accepted → Closed or Rejected. “Convert to invoice” copies all lines. Progress invoicing (Plus+) lets one estimate drive multiple partial invoices.

### 7.6 Payment links

Standalone pay-me page. Fields: amount, memo, customer (optional), accepted methods. QBO generates a shareable URL and a QR code. Received payments auto-reconcile to a chosen deposit-to account.

### 7.7 Customers screen

List columns: Customer, Company, Phone, Email, Open balance. Side panel on click shows open balance, year-over-year sales, recent transactions, notes, attachments.

**Customer record fields:** Title, First/Middle/Last, Suffix, Company, Display name as, Email, Phone, Mobile, Fax, Other, Website, Billing address, Shipping address, Notes, Attachments, Payment and billing (terms, preferred delivery method, preferred payment method, opening balance, as-of date), Tax info (tax exempt, resale cert), Language, Additional info (customer type, is sub-customer, currency).

**Row actions:** Create invoice, estimate, sales receipt, statement; receive payment; make inactive.

### 7.8 Products & services

**Types:** Inventory (Plus+ only), Non-inventory, Service, Bundle.

**Fields:** Name, SKU, Category, Class, Sales info (sales price/rate, income account, is taxable), Purchase info (purchase description, cost, expense account, preferred vendor), Inventory (initial qty on hand, as-of date, reorder point, inventory asset account), Bundle components, Image, Attachments.

### 7.9 Functional requirements

- FR-SL-01: Invoice numbers increment per realm; manual override allowed but warned on duplicate.
- FR-SL-02: Credit memos and refund receipts must link to an existing customer and post to A/R correctly.
- FR-SL-03: Online payment toggle requires an active QuickBooks Payments merchant account.
- FR-SL-04: Progress invoicing enforces that cumulative billed ≤ estimate total unless user explicitly allows overbilling.
- FR-SL-05: Inventory sales decrement on-hand qty immediately on save; cost of goods sold posts via weighted-average or FIFO as set in Account & Settings.

## 8. Functional Requirements — Expenses

### 8.1 Sub-navigation

Expenses • Bills (Essentials+) • Vendors (Suppliers in UK/AU) • Purchase orders (Plus+).

### 8.2 Expenses screen

List of money-out transactions: expenses, checks, bills, bill payments, purchase orders, vendor credits, credit-card credits. Columns: Date, Type, No., Payee, Category, Total, Status, Action.

**Toolbar:** New transaction → (Expense, Check, Bill, Pay bills, Purchase order, Vendor credit, Credit card credit, Print checks).

**Filters:** Type, Status (open/overdue/paid), Date, Payee, Category.

### 8.3 Expense form fields

- Payee
- Payment account (bank or credit card)
- Payment date
- Payment method (Cash, Check, Credit card, etc. — editable list)
- Reference/check no.
- Permit/location/class/tags
- Category details table: Category, Description, Amount, Billable (customer), Markup %, Tax, Class, Location
- Item details table (Plus+): Product/Service, Description, Qty, Rate, Amount, Billable, Markup, Tax, Class, Location
- Memo, Attachments

### 8.4 Bill form (Essentials+)

Same structure as expense but posts to Accounts Payable until paid. Extra fields: Bill date, Due date, Terms. Actions: Save and schedule payment, Make recurring, Copy, Void.

### 8.5 Pay bills screen

- Filter by payee / due date / overdue.
- Select multiple bills; choose payment account, payment date, starting check no.
- Partial payment supported per bill.
- Integration with QuickBooks Bill Pay (ACH/check via Melio partnership).

### 8.6 Purchase orders (Plus+)

Non-posting until copied to a bill or expense. Statuses: Open → Partial → Closed. Fields mirror Bill form plus Ship to and PO number.

### 8.7 Vendors screen

**List columns:** Vendor, Phone, Email, Open balance.

**Vendor record fields:** Title/Name, Company, Email, Phone, Mobile, Fax, Website, Billing address, Account no., Business ID no., Notes, Attachments, Terms, Opening balance (as-of), Tax info (1099 tracked, Tax ID / EIN / SSN, 1099 form type), Default expense category, Currency.

**Row actions:** Create bill, expense, check, purchase order; make inactive.

### 8.8 Functional requirements

- FR-EX-01: Billable expenses appear in the related customer's “unbilled activity” and can be pulled into the next invoice.
- FR-EX-02: Vendor 1099 tracking flag drives inclusion in the 1099 filing workflow.
- FR-EX-03: Purchase orders are non-posting; converting to a bill must copy lines and preserve the PO link.
- FR-EX-04: Multi-currency bills (Essentials+) post the home-currency equivalent using the exchange rate on the bill date; later payment at a different rate books a realized FX gain/loss.

## 9. Functional Requirements — Projects, Time, Mileage

### 9.1 Projects (Plus/Advanced)

**Screens:** Project list • Project detail (Overview, Transactions, Time activity, Project reports, Hourly cost rate, Notes).

**Project record fields:** Project name, Customer (required), Status (In progress / Completed / Canceled), Start date, End date, Notes, Attachments.

**Transactions:** any invoice, expense, bill, time entry, or journal entry can be tagged to a project; the detail page shows income, costs, profit margin in real time.

**Project reports:** Project profitability, Time cost by employee, Unbilled time and expenses.

**Functional requirements:**

- FR-PR-01: A project must belong to exactly one customer; sub-customer rollups are read-only in project reports.
- FR-PR-02: Hourly cost rates per employee drive labor cost on time entries.
- FR-PR-03: Billable items attached to a project appear in “Unbilled activity” on the customer's next invoice.

### 9.2 Time tracking

Built-in (basic) or QuickBooks Time (premium add-on with GPS, geofencing, crew, schedules).

**Screens:** Time entries list • Single time activity • Weekly timesheet • Who's working (QB Time) • Schedule.

**Time entry fields:** Name (employee/vendor), Date, Customer/Project (billable toggle), Service item, Hours (duration or start/end), Description, Class, Location, Tags.

**Approval workflow:** Submit → Approve → Pulled into payroll or invoice.

**Functional requirements:**

- FR-TM-01: Billable hours sync to the customer's unbilled activity and respect the service item's billing rate.
- FR-TM-02: Approved hours sync to payroll pay runs if the employee is paid hourly.
- FR-TM-03: QB Time mobile captures GPS location on clock-in/out when enabled by admin.

### 9.3 Mileage

**Screens:** Mileage list • Add trip • Vehicles.

**Trip fields:** Date, Start location, End location, Distance (miles/km), Purpose (Business/Personal), Vehicle, Notes.

**Vehicle fields:** Make, Model, Year, License, Default deduction method (Standard mileage / Actual expenses).

**Mobile app:** auto-tracking via GPS (iOS/Android) with swipe-to-categorize each trip.

**Functional requirements:**

- FR-ML-01: Deductible miles are calculated using the IRS standard rate for the trip year.
- FR-ML-02: Business trips flow into Schedule C (QBSE/Solopreneur) or an expense category (QBO).

## 10. Functional Requirements — Payroll

### 10.1 Editions (US)

| Tier | Includes |
|---|---|
| Core | Full-service payroll, auto taxes & forms, health benefits, 1099 e-file, next-day direct deposit |
| Premium | All Core + same-day direct deposit, HR support, workers' comp admin, QB Time Premium |
| Elite | All Premium + personal HR advisor, tax penalty protection, expert setup, project tracking, QB Time Elite |

### 10.2 Sub-navigation

Overview • Employees • Contractors • Workers' comp • Benefits • Taxes • Reports (payroll-specific).

### 10.3 Employees screen

**List columns:** Name, Pay method, Pay rate, Status.

**Employee profile:** Personal (name, SSN, DOB, address, email, phone), Employment (hire date, status, title, work location, class), Pay (frequency, type — hourly/salary/commission, rate, overtime, PTO policy, additional pay types), Deductions and contributions (401k, HSA, garnishments), Tax withholdings (W-4, state), Payment method (direct deposit accounts with split %, or paper check), Documents (self-service upload), Workers' comp class.

### 10.4 Run payroll flow

1. Choose pay schedule (weekly, biweekly, semimonthly, monthly).
2. Review hours (pulled from Time) and salaries.
3. Add bonuses, commissions, reimbursements.
4. Apply deductions and contributions.
5. Preview gross-to-net per employee.
6. Submit; QBO files taxes and posts GL entries automatically.

### 10.5 Contractors

- Add contractor (triggers W-9 request email).
- Pay by direct deposit or check.
- Track 1099-NEC / 1099-MISC thresholds.
- E-file 1099s at year end.

### 10.6 Taxes screen

| Section | Behavior |
|---|---|
| Upcoming | Next federal, state, local taxes and forms with due dates |
| Paid | History of filed/paid taxes with receipts |
| Forms | 941, 940, W-2, W-3, state unemployment, local; downloadable PDFs |
| Adjustments | Prior payroll adjustments, agency notices |

### 10.7 Benefits

Integrated marketplace: health insurance (SimplyInsured partnership), 401(k) (Guideline partnership), HSA, workers' comp (AP Intego), commuter benefits.

### 10.8 Functional requirements

- FR-PY-01: QBO calculates federal, state, and local payroll taxes and remits them on behalf of the employer (Core+ tiers).
- FR-PY-02: Direct deposit cutoffs are tier-dependent (5-day for Core setup, next-day once enrolled, same-day for Premium/Elite).
- FR-PY-03: Year-end W-2 and 1099 forms are e-filed with the IRS/SSA and delivered to recipients by the January deadline.
- FR-PY-04: Payroll journal entries post to the appropriate liability and expense accounts automatically.
- FR-PY-05: Elite tier includes tax-penalty protection up to $25,000/year when QBO is at fault.

## 11. Functional Requirements — Reports

### 11.1 Sub-navigation

Standard • Custom reports • Management reports • Performance center (Advanced).

### 11.2 Standard report categories

| Category | Representative reports |
|---|---|
| Favorites | User-pinned |
| Business overview | Profit and Loss, Balance Sheet, Statement of Cash Flows, Audit Log, Company Snapshot |
| Who owes you | A/R Aging Summary and Detail, Open Invoices, Collections Report, Invoices and Received Payments, Statement List |
| Sales and customers | Sales by Customer, Sales by Product/Service, Income by Customer Summary, Customer Contact List, Deposit Detail |
| What you owe | A/P Aging Summary and Detail, Unpaid Bills, Bill Payment List, Vendor Balance Summary |
| Expenses and vendors | Purchases by Vendor, Expenses by Vendor Summary, Transaction List by Vendor, 1099 Transaction Detail |
| Sales tax | Sales Tax Liability, Taxable Sales Summary |
| Employees | Employee Contact List, Time Activities by Employee, Recent/Edited Time Activities |
| For my accountant | Journal, General Ledger, Trial Balance, Reconciliation Reports, Transaction List by Date, Account List |
| Payroll | Payroll Summary, Payroll Details, Payroll Tax Liability, Payroll Tax Payments, W-2 Summary, Workers' Comp |
| Projects (Plus+) | Project Profitability, Time Cost by Employee, Unbilled Time and Expenses |
| Budgets (Plus+) | Budget vs. Actuals, Budget Overview, Profit and Loss Budget Performance |

### 11.3 Report viewer controls

- Date range picker (presets + custom)
- Accounting method (Cash / Accrual)
- Rows / Columns grouping
- Filter by any dimension (customer, vendor, class, location, tag, product)
- Compare columns (prior period, prior year, % of total, % change)
- Save customization → lands in Custom reports
- Export to Excel / PDF
- Email now / Schedule email
- Drill into any amount to the originating transactions

### 11.4 Custom reports

Saved customizations the user can re-open; can be scheduled for recurring email delivery to any address list.

### 11.5 Management reports

Bundled report packages (Company Overview, Sales Performance, Expenses Performance). Add cover page, table of contents, preliminary pages, included reports, end notes. Export as single PDF.

### 11.6 Performance center (Advanced)

Custom chart builder: choose data source, chart type, filters, grouping; pin to dashboard.

### 11.7 Functional requirements

- FR-RP-01: All financial reports respect the selected accounting method and reporting currency.
- FR-RP-02: Scheduled reports run under the scheduling user's permissions; recipients receive attached PDF/Excel.
- FR-RP-03: Drill-through opens the underlying transaction register filtered to the clicked cell.
- FR-RP-04: Audit Log is append-only and cannot be edited or purged.

## 12. Functional Requirements — Taxes

### 12.1 Sub-navigation (US)

Sales tax • 1099 filings.

### 12.2 Sales tax center (US, Automated Sales Tax)

**Screens:** Overview • Returns • Settings • Agencies.

**Overview cards:** Upcoming returns (per agency, with due dates and amounts), Recent transactions, Economic nexus insights (Advanced).

**Setup fields:** Business address (drives tax jurisdictions), Nexus states/provinces, Agency registration IDs, Filing frequency per agency (monthly, quarterly, annually), Product tax categories (per item).

**Transaction behavior:** When an invoice/sales receipt is saved, QBO's automated tax engine computes tax based on ship-to address, customer taxability, item taxability, and rate rules. Users may override per line.

**Returns workflow:** Prepare return → Review (line-by-line) → Mark as filed → Record payment. In supported states, e-file directly.

### 12.3 VAT / GST centers (UK, AU, CA, etc.)

Same pattern, with jurisdiction-specific features:

- UK: Making Tax Digital (MTD) compliant submission to HMRC; VAT return boxes 1–9; flat-rate scheme supported.
- AU: BAS (Business Activity Statement) prep, GST-inclusive or exclusive pricing, lodgement via SBR.
- CA: GST/HST/PST/QST per province; input tax credits tracked.

### 12.4 1099 filing (US)

**Workflow:** Review vendors → Confirm payments → Choose form (1099-NEC / 1099-MISC) → E-file with IRS → Deliver to contractors by email or mail (paid add-on).

**Thresholds:** $600 default per vendor per year; updates follow IRS rule changes.

### 12.5 Functional requirements

- FR-TX-01: Automated Sales Tax uses current rate tables maintained by Intuit per jurisdiction; manual overrides are flagged in the return.
- FR-TX-02: Changing a saved transaction's tax recomputes but preserves the historical rate used.
- FR-TX-03: Filed returns are immutable; corrections post as adjustments in the next period.
- FR-TX-04: MTD submissions to HMRC use the digital signature on file and are retained for 6 years.
- FR-TX-05: 1099 e-file produces per-contractor copies and the IRS transmittal.

## 13. Functional Requirements — Accounting

### 13.1 Sub-navigation

Chart of accounts • Reconcile • (Journal entries and Audit log are accessible here and via gear menu).

### 13.2 Chart of Accounts (COA)

**List columns:** Name, Type, Detail type, QuickBooks Balance, Bank Balance (if connected), Action.

**Account types supported:**

- Assets: Bank, Accounts Receivable, Other Current Assets, Fixed Assets, Other Assets
- Liabilities: Accounts Payable, Credit Card, Other Current Liabilities, Long Term Liabilities
- Equity: Equity
- Income: Income, Other Income
- Expense: Expense, Other Expense, Cost of Goods Sold

**Account record fields:** Account type, Detail type, Name, Description, Is sub-account of (parent), Default tax code, Unapplied-balances flag (system accounts), Opening balance (as-of), Account number (if numbered COA enabled).

**Row actions:** Edit, Make inactive, Run report, View register (for balance-sheet accounts).

### 13.3 Register (per balance-sheet account)

Ledger view of every transaction hitting the account: Date, Type, No., Payee, Memo, Payment/Deposit, ✓ (reconciled), Balance. Inline edit, add transaction, filter, sort.

### 13.4 Journal entries

**Fields:** Journal date, Journal no., line table (Account, Debits, Credits, Description, Name, Class, Location, Tags). Totals must balance (sum of debits = sum of credits).

**Options:** Reverse on a chosen date (creates an offsetting JE), Adjusting entry (flag for accountant reports).

### 13.5 Audit log (gear > Tools > Audit log)

Immutable log of every event: logins, edits, deletes, user changes, settings changes. Filter by user, date, event. Shows before/after values. Export to CSV.

### 13.6 Close the books

**Settings path:** gear > Account & Settings > Advanced > Close the books.

Enter closing date and optional password. Transactions dated on or before the closing date are warned or blocked (configurable) on edit.

### 13.7 Functional requirements

- FR-AC-01: COA cannot contain duplicate names within the same type and parent.
- FR-AC-02: Deleting an account is replaced by “make inactive”; historical transactions keep the account reference.
- FR-AC-03: Journal entries must balance to the hundredth of the realm currency.
- FR-AC-04: Closing-date password overrides are logged with user, timestamp, and the affected transaction.
- FR-AC-05: Multi-currency, once enabled, cannot be disabled on the realm.

## 14. Functional Requirements — My Accountant, Apps, Commerce

### 14.1 My Accountant

**Purpose:** collaborate with an external accountant.

**Screens:** Requests • Shared documents • Find a pro.

**Request workflow:** Accountant creates requests (list of tasks, documents needed, due date). Client sees them in My Accountant, attaches files, marks complete.

**Invite accountant:** email invite grants accountant-user access; they appear in QuickBooks Online Accountant (QBOA) with their own tools (reclassify transactions, write off invoices, undo reconciliation, prep for taxes).

### 14.2 Apps marketplace

**Screens:** Overview • Find apps • My apps • Firm apps (QBOA).

**Features:**

- Browse 750+ certified apps by category (CRM, inventory, e-commerce, payroll, time, analytics).
- One-click OAuth connect; apps receive scoped API tokens.
- Manage connected apps (disconnect, re-authorize, view permissions).
- In-product billing for apps that bill through Intuit.

### 14.3 Commerce (multi-channel, Plus/Advanced in supported regions)

**Purpose:** sync sales from marketplaces and storefronts into QBO.

**Supported channels:** Shopify, Amazon, eBay, Etsy, Square, WooCommerce, BigCommerce, Walmart (varies by region).

**Features:**

- Central inventory (SKU, on hand, price) synced across all channels.
- Order sync with per-channel fees mapped to expense categories.
- Payout matching: deposits from marketplaces auto-matched against gross sales + fee breakdown.
- Returns and refunds sync as credit memos.

### 14.4 Functional requirements

- FR-MY-01: Accountant requests are visible to all client admins; completing one notifies the accountant.
- FR-AP-01: API tokens issued via the marketplace are scoped and revocable from My apps.
- FR-CM-01: Commerce inventory syncs are per-SKU and run at least hourly; conflicts are surfaced for user resolution rather than silently overwritten.

## 15. Functional Requirements — Settings (Gear menu)

The gear icon exposes every system-wide setting, segmented into four columns.

### 15.1 Your Company

| Setting | Purpose |
|---|---|
| Account and settings | Company, usage, sales, expenses, payments, time, advanced |
| Manage users | Add, edit, deactivate; assign roles; view audit log of user actions |
| Custom form styles | Invoice/estimate/sales receipt templates; logo, colors, fonts, footer |
| Chart of accounts | Shortcut to COA |
| QuickBooks Labs | Opt-in beta features |

### 15.2 Lists

| Setting | Purpose |
|---|---|
| All lists | Index of every list in the realm |
| Products and services | Shortcut |
| Recurring transactions | Scheduled/reminder/unscheduled templates |
| Attachments | Central attachment library |
| Custom fields | Add fields to transactions and names (Plus/Advanced) |
| Classes / Locations | Dimension lists (Plus+) |
| Payment methods, Terms, Tags | Supporting lists |

### 15.3 Tools

| Setting | Purpose |
|---|---|
| Order checks | Order pre-printed checks from Intuit |
| Import data | Customers, Vendors, Chart of Accounts, Products/Services, Invoices (CSV/Excel) |
| Import desktop data | Convert a QBDT file to QBO |
| Export data | Lists and reports to Excel |
| Reconcile | Shortcut to Banking > Reconcile |
| Budgeting | Create and manage budgets (Plus/Advanced) |
| Audit log | Immutable event history |
| SmartLook | Share-screen with Intuit support |

### 15.4 Profile

| Setting | Purpose |
|---|---|
| User profile | Name, email, phone, password, MFA |
| Feedback | Send product feedback |
| Privacy | Personal data download/delete |
| Sign out | End session |

### 15.5 Account and Settings (detail)

**Tabs:** Company • Billing & subscription • Usage • Sales • Expenses • Payments • Time • Advanced.

- **Company:** name, logo, legal name, EIN, address, customer-facing email, contact, industry, tax form (Sole prop, LLC, S-Corp, etc.).
- **Billing & subscription:** plan, payroll plan, QB Time, QB Payments — upgrade, downgrade, cancel, payment method.
- **Usage:** live counters for billable users, chart-of-accounts size, classes, locations, tag groups vs plan limits.
- **Sales:** customize invoice template defaults, preferred invoice terms, shipping on/off, deposit on/off, discount on/off, tips on/off, online delivery, statements settings, late fees.
- **Expenses:** show items table, show tags, track expenses by customer, make expenses billable (with markup %), default bill payment terms, PO on/off with custom fields.
- **Payments:** enable QB Payments; set deposit account; configure which payment methods are offered.
- **Time:** first day of workweek, show service field on timesheets, allow time tracking per employee.
- **Advanced:** fiscal year start, tax year, accounting method, close the books, chart of accounts (enable account numbers, enable sub-accounts), categories (classes, locations, tags), automation (auto-apply credits, auto-invoice, copy estimates to invoices), projects, time tracking, currency (home currency, multi-currency — one-way switch), other preferences (date format, number format, warn on duplicate check/bill/invoice/journal, sign-out after inactivity).

### 15.6 Functional requirements

- FR-ST-01: Only Primary Admin and Company Admins see all settings tabs; other roles see a subset.
- FR-ST-02: Enabling multi-currency, closing the books, or switching accounting method are flagged as high-impact and logged in the audit log.
- FR-ST-03: User roles default to least privilege; permissions are additive, not subtractive.
- FR-ST-04: Advanced edition allows custom roles with per-area granularity (View / Create / Edit / Delete on each module).

## 16. Mobile App Requirements

### 16.1 Platforms

- iOS 15+ (iPhone, iPad), native Swift
- Android 9+, native Kotlin
- Separate apps: QuickBooks (main), QuickBooks Workforce (employee self-service pay stubs / W-2s), QuickBooks GoPayment (card acceptance), QuickBooks Time (time tracking), QuickBooks Self-Employed.

### 16.2 Core features (parity scope)

| Feature | iOS | Android |
|---|---|---|
| Dashboard overview | Yes | Yes |
| Create invoice | Yes | Yes |
| Create estimate | Yes | Yes |
| Record expense | Yes | Yes |
| Receipt capture (camera + OCR) | Yes | Yes |
| Mileage auto-track (GPS) | Yes | Yes |
| Customer and vendor list | Yes | Yes |
| Enter bills | Partial | Partial |
| Bank feed review | Yes | Yes |
| Reports (core set) | Yes | Yes |
| Payroll run approval | Yes | Yes |
| Projects view | Yes | Yes |
| Reconcile | No (web only) | No (web only) |
| Full Advanced features | No | No |

### 16.3 Offline behavior

- Receipt and mileage capture queue offline and sync when connection returns.
- Transaction creation requires connectivity; drafts saved locally.

### 16.4 Functional requirements

- FR-MB-01: Biometric authentication (Face ID / Touch ID / Android Biometric) available for app unlock after Intuit sign-in.
- FR-MB-02: Push notifications for invoice views, payments received, bill due, payroll reminders, @mentions.
- FR-MB-03: Mobile UI respects per-user permissions set on the web.
- FR-MB-04: Mileage GPS runs with battery-optimized sampling; user may toggle auto-track off.

## 17. Non-Functional Requirements

### 17.1 Performance

- Page interactive (dashboard, time to first meaningful paint) ≤ 3 s on a 10 Mbps connection.
- Transaction save round-trip ≤ 1.5 s at the 95th percentile.
- Standard report generation ≤ 10 s for up to one fiscal year of data; large custom reports progressively rendered.
- Bank feed refresh completes within 30 s per account for incremental updates.

### 17.2 Scalability

- A single realm must support at least 350,000 line items/year (Advanced), 40 classes/locations (Plus) or unlimited (Advanced), and 25 billable users.
- The platform as a whole serves millions of concurrent realms.

### 17.3 Availability

- Target uptime 99.9% monthly, excluding planned maintenance windows announced ≥ 72 hours in advance.
- Multi-region failover; tenant data is replicated synchronously within region, asynchronously cross-region.

### 17.4 Security

- TLS 1.2+ in transit; AES-256 at rest for attachments and PII.
- MFA mandatory for Primary Admin on new accounts.
- Password policy: 8+ chars with complexity; reuse blocked for last N passwords.
- Session timeout configurable; sign-out after inactivity.
- Role-based access control with per-feature granularity; custom roles (Advanced).
- Segregated per-realm encryption keys.

### 17.5 Compliance

- SOC 2 Type II (annual audit).
- PCI DSS for payment card handling (Intuit Merchant Services).
- GDPR for EEA/UK data subjects; data residency and DSAR tools.
- CCPA for California residents.
- HMRC MTD for VAT (UK).
- IRS e-file requirements for W-2, 1099, 94x series (US).
- ATO SBR/STP (Australia payroll).

### 17.6 Usability

- WCAG 2.1 AA conformance target.
- Localized UI: en-US, en-CA, en-GB, en-AU, en-IE, en-IN, en-SG, en-ZA, fr-CA, es-MX (varies by SKU).
- Contextual help in every screen (Intuit Assist + Help panel).

### 17.7 Reliability and recoverability

- Point-in-time restore available to accountants for 90 days.
- Daily backups retained per Intuit retention policy.
- Audit log is immutable and retained for the life of the realm.

### 17.8 Localization and i18n

- Currency per realm (one home currency; multi-currency optional, one-way enable).
- Date, number, address formats follow locale.
- Tax engine swapped per edition (US sales tax, UK VAT, AU GST, CA GST/HST/PST/QST, IN GST).

## 18. Data Model (core entities)

### 18.1 Entity summary

| Entity | Scope | Key relationships |
|---|---|---|
| Company (Realm) | Root | Owns everything below |
| Account | COA node | Parent Account, Currency |
| Customer | A/R party | Parent Customer (sub-customer), Currency, Terms |
| Vendor | A/P party | Terms, Currency, 1099 flag |
| Employee | Payroll party | Workers' comp class, Pay schedule |
| Item (Product/Service) | Sellable/purchasable | Income Account, Expense Account, Inventory Asset Account, Parent Item (bundle) |
| Class | Dimension | Parent Class |
| Location / Department | Dimension | — |
| Tag Group / Tag | Dimension | Tag belongs to Group |
| Invoice | Transaction | Customer, A/R Account, Line Items |
| Estimate | Transaction | Customer |
| Sales Receipt | Transaction | Customer, Deposit-to Account |
| Credit Memo | Transaction | Customer |
| Refund Receipt | Transaction | Customer, Payment Method |
| Payment | Transaction | Customer, Deposit-to Account, Linked Invoices |
| Bill | Transaction | Vendor, A/P Account, Line Items |
| Bill Payment | Transaction | Vendor, Pay Account, Linked Bills |
| Vendor Credit | Transaction | Vendor |
| Purchase Order | Non-posting | Vendor, Line Items |
| Expense | Transaction | Pay Account, Payee |
| Check | Transaction | Bank Account, Payee |
| Transfer | Transaction | From Account, To Account |
| Journal Entry | Transaction | Line (Account, Debit, Credit, Name) |
| Deposit | Transaction | Deposit-to Account, Payments Received, Other Income Lines |
| Time Activity | Record | Employee/Vendor, Customer/Project, Item |
| Mileage Trip | Record | Vehicle, Customer/Project |
| Project | Container | Customer |
| Budget | Plan | Period, Accounts |
| Tax Rate / Tax Code | Config | Tax Agency |
| Attachment | Blob | Any entity above |
| Audit Log Entry | Immutable | Any mutation |

### 18.2 Key invariants

- Every posting transaction balances: sum of debits = sum of credits in realm currency.
- Inventory on hand = sum of inventory adjustments + purchases − sales (negative on hand warned by default).
- A/R total across all customers = balance of the A/R account.
- A/P total across all vendors = balance of the A/P account.
- Realm currency is fixed at setup; multi-currency adds foreign-currency sub-ledgers linked by exchange-rate rows.

### 18.3 Identifier conventions

- Entity IDs are opaque integers per realm, stable for the life of the record.
- SyncToken is incremented on every update; required for optimistic concurrency on API writes.
- DocNumber (invoice no., bill no., etc.) is user-visible and can duplicate with warning.

## 19. External Integrations

### 19.1 Bank and card feeds

- **Aggregators:** Finicity (primary; Mastercard-owned, same corporate family since 2020), Plaid, Yodlee, MX.
- **Direct OFX:** a long tail of US banks with OFX servers.
- **Manual import:** .qbo, .ofx, .qfx, .csv (user-mapped columns).
- **FDX standard** adoption is in progress across North American banks.

### 19.2 Payments

- **QuickBooks Payments:** ACH, Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay.
- **Third-party:** PayPal, Venmo, Square (via app connectors).
- **Bill Pay:** Melio-powered ACH and check to vendors.

### 19.3 Intuit ecosystem

- **TurboTax** — export Schedule C from QBSE/Solopreneur.
- **Mailchimp** — sync customer lists for campaigns.
- **Credit Karma** — identity + credit context (consumer).
- **QuickBooks Capital / Loans** — financing offers driven off ledger data.
- **Intuit Assist** — generative AI for drafting invoices, summarizing cash flow, proposing categorizations.

### 19.4 QuickBooks App Store

Certified third-party apps (750+). Categories include CRM (HubSpot, Salesforce), inventory (SOS, Katana, inFlow), e-commerce (Shopify, Amazon, WooCommerce), expense (Expensify, Bill), time (TSheets → QB Time, Hubstaff), reporting (Fathom, LivePlan, Spotlight), industry verticals, and automation (Zapier, Make).

### 19.5 Public API surface (summary)

- Base URL (prod): `https://quickbooks.api.intuit.com/v3/company/{realmId}`
- Auth: OAuth 2.0 + OpenID Connect; access token 1 hour, refresh 100 days.
- Rate limits: 500 requests/min/realm (baseline), 40 batch operations per call, with elevated allowances for certified partners.
- Minor version pinning: `?minorversion=N` (e.g., 75) stabilizes API behavior across releases.
- Webhooks: entity create/update/delete per realm subscription; payload includes CDC metadata.
- Sandbox: dedicated sandbox companies per developer account.

### 19.6 Export and interoperability

- Export every list to Excel/CSV.
- Export reports to PDF or Excel.
- Full data export is request-based via Intuit (for migrations) and lists-plus-reports otherwise.

## 20. Appendices

### 20.1 Glossary

- **Realm:** a single company file; a subscription unit.
- **Bank feed:** automated import of transactions from a financial institution.
- **Reconcile:** the process of matching QBO's ledger to a bank/card statement.
- **Class / Location:** reporting dimensions available in Plus and Advanced.
- **Tag:** non-financial label applied to transactions for segment reporting.
- **COA:** Chart of Accounts.
- **A/R / A/P:** Accounts Receivable / Accounts Payable.
- **1099-NEC:** US tax form for nonemployee compensation.
- **MTD:** Making Tax Digital — UK HMRC's digital VAT scheme.

### 20.2 Representative use cases

1. **Record an invoice and get paid online.** Sales > Invoices > New; fill customer, item, qty, rate; enable online payment; email. Payment auto-records and deposits to the configured account.
2. **Reconcile a month.** Accounting > Reconcile > choose bank account > enter statement balance > tick matching transactions > Finish.
3. **Run payroll.** Payroll > Run payroll > select pay schedule > review hours > submit > taxes auto-filed.
4. **Produce a P&L for the board.** Reports > Profit and Loss > set date range > compare prior year > Save customization > Email monthly.
5. **Share with accountant.** My Accountant > Invite > accountant accepts > gains accountant tools.

### 20.3 Screen inventory summary

QBO exposes approximately 150 distinct top-level screens across modules in its highest edition (Advanced with Payroll Elite, QB Time, and Commerce). This SRS covers each module's primary screens and flows; a pixel-level field inventory for every modal, settings pane, and tier-conditional variant is recommended as a Phase 2 artifact scoped per module.

### 20.4 Open items for a Phase 2 expansion

- Field-level requirements for every payroll jurisdiction (US 50-state / UK / CA / AU) — significant per-locale variance.
- Advanced workflow automation (visual builder in Advanced tier) — trigger/condition/action catalog.
- Spreadsheet Sync (Advanced) — Excel-plugin mapping and permissions.
- Revenue Recognition (Advanced) — schedules, waterfall, deferred revenue triggers.
- Batch invoicing (Advanced) — bulk templates, mail merge rules.
- Intuit Assist — prompt surfaces, guardrails, audit expectations.

### 20.5 Revision history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-04 | Initial SRS drafted from public QBO surface by Build Your Vision |
