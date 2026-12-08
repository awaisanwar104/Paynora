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

Still to come in Part 1: two-factor login (TOTP), passkeys and Google sign-in, password reset by email,
and sending invite emails (invites already work: the person joins automatically when they sign up with
the invited address).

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
```

## Project layout

```
prisma/schema.prisma        data model (money is BigInt cents)
prisma/migrations/          includes the ledger-integrity triggers
src/lib/ledger/             validation, posting, reversal, balances, reports, chart templates
src/lib/auth.ts             sessions, current company, permission checks
src/lib/team.ts             company settings, lock date, invites and roles
src/app/(auth)/             login and sign-up
src/app/(app)/              the signed-in app (dashboard, accounts, journal, reports, audit, settings)
tests/                      Vitest unit and database tests
e2e/smoke.cjs               Playwright end-to-end walkthrough
```

## Deploying to Netlify

The site runs on Netlify, with Postgres hosted on [Neon](https://neon.tech).

1. Create a free Neon project.
2. In Netlify (Project configuration → Environment variables), set either `DATABASE_URL` to Neon's **direct** connection string (not the pooled one), or `PGHOST`, `PGUSER`, `PGPASSWORD` and `PGDATABASE`. Mark the password as secret. `scripts/database-url.mjs` builds the URL from the `PG*` variables when `DATABASE_URL` is not set.
3. Every Netlify build runs `prisma migrate deploy` before `next build`, so the schema and the ledger balance triggers are applied automatically. Deploy previews currently share the same database.
