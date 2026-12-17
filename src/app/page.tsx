import Image from "next/image";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { LogoMark } from "@/components/logo";
import { LandingNav } from "@/components/landing/nav";
import { BalanceDemo } from "@/components/landing/balance-demo";
import { Reveal } from "@/components/landing/reveal";

export const metadata = {
  title: { absolute: "Paynora · Accounting that can't go out of balance" },
  description:
    "Cloud bookkeeping for growing businesses. Double-entry enforced by the database, undo for every mistake, and reports you can trust.",
};

const INK = "#0E1330";

export default async function Home() {
  const signedIn = !!(await getSession());
  return (
    <div className="overflow-x-clip bg-[#F7F8FC] text-[#111827] [color-scheme:light]">
      <LandingNav signedIn={signedIn} />
      <Hero signedIn={signedIn} />
      <BuiltFor />
      <Product />
      <Promises />
      <Security />
      <Roadmap />
      <FinalCta signedIn={signedIn} />
      <Footer />
    </div>
  );
}

/* ------------------------------------------------------------------ hero */

function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="relative overflow-hidden bg-[#0E1330] pb-28 pt-[148px] text-white">
      <div className="pn-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
      <div
        className="pointer-events-none absolute left-1/2 top-[-240px] h-[720px] w-[1100px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{ background: "radial-gradient(closest-side, rgba(59,63,216,0.55), transparent)" }}
        aria-hidden="true"
      />
      <div className="relative mx-auto max-w-[1200px] px-6">
        <div className="mx-auto max-w-[1040px] text-center">
          <p className="pn-rise inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[13px] font-medium text-[#C9CCF0]">
            <span className="size-1.5 rounded-full bg-[#14C8A0]" /> Now in early access
          </p>
          <h1
            className="pn-rise mt-6 font-serif text-[44px] font-black leading-[1.05] tracking-[-0.02em] sm:text-[60px] lg:text-[72px]"
            style={{ animationDelay: "80ms" }}
          >
            Accounting that <em className="not-italic text-[#14C8A0]">can&apos;t</em>
            <br className="hidden sm:block" /> go out of balance.
          </h1>
          <p className="pn-rise mx-auto mt-6 max-w-[620px] text-[17px] leading-[28px] text-[#B9BDE3] sm:text-[19px] sm:leading-[30px]" style={{ animationDelay: "160ms" }}>
            Paynora is calm, precise bookkeeping for growing businesses. Double-entry is enforced all the way down to
            the database, every mistake has an undo, and your reports are right the first time.
          </p>
          <div className="pn-rise mt-9 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: "240ms" }}>
            {signedIn ? (
              <Link href="/dashboard" className="pn-btn h-12 rounded-xl bg-[#14C8A0] px-6 text-[15px] text-[#0E1330] hover:bg-[#3FE0BA]">
                Open your dashboard →
              </Link>
            ) : (
              <>
                <Link href="/signup" className="pn-btn h-12 rounded-xl bg-[#14C8A0] px-6 text-[15px] text-[#0E1330] hover:bg-[#3FE0BA]">
                  Start free →
                </Link>
                <Link href="/login" className="pn-btn h-12 rounded-xl border border-white/20 px-6 text-[15px] text-white hover:bg-white/10">
                  Log in
                </Link>
              </>
            )}
          </div>
          <p className="pn-rise mt-5 text-[13px] text-[#8D92C2]" style={{ animationDelay: "300ms" }}>
            No credit card · Set up in two minutes · Light and dark mode
          </p>
        </div>

        {/* product visual */}
        <div className="pn-rise relative mx-auto mt-20 max-w-[1080px]" style={{ animationDelay: "380ms" }}>
          <div
            className="pointer-events-none absolute -inset-x-10 -bottom-10 top-20 rounded-[40px] opacity-70 blur-3xl"
            style={{ background: "radial-gradient(closest-side, rgba(20,200,160,0.28), transparent)" }}
            aria-hidden="true"
          />
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#141A38] shadow-[0_40px_120px_rgba(0,0,0,0.55)] [transform:perspective(2000px)_rotateX(6deg)]">
            <div className="flex h-9 items-center gap-2 border-b border-white/10 px-4">
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="mx-auto rounded-md bg-white/5 px-3 py-0.5 text-[11px] text-[#8D92C2]">app.paynora.com/dashboard</span>
            </div>
            <Image
              src="/product/dashboard.png"
              alt="The Paynora dashboard showing cash in bank, net income, a six-month income and expenses chart and recent journal entries"
              width={2880}
              height={1800}
              priority
              className="block h-auto w-full"
            />
          </div>

          <div className="pn-float absolute -bottom-16 -left-4 hidden md:block lg:-left-16">
            <BalanceDemo />
          </div>

          <div className="pn-float absolute -right-4 top-24 hidden rounded-xl border border-white/10 bg-[#141A38]/90 p-4 text-[13px] shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl lg:-right-12 lg:block" style={{ animationDelay: "-3s" }}>
            <div className="text-[#9EA3CF]">Trial balance</div>
            <div className="mt-1 font-semibold tabular-nums text-white">$1,250,000.00 = $1,250,000.00</div>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#0D3A33] px-2 py-0.5 text-[12px] font-semibold text-[#3FE0BA]">
              <span className="size-1.5 rounded-full bg-current" /> Balanced
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ built for */

function BuiltFor() {
  const items = ["Restaurants & cafés", "Retail & e-commerce", "Agencies & services", "Construction", "Freelancers", "Accounting firms"];
  return (
    <section className="border-b border-[#E5E7EB] bg-white py-10">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-5 px-6 md:flex-row md:justify-between">
        <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[#5B6271]">Built for</p>
        <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 font-serif text-[17px] font-bold text-[#2A2F52]">
          {items.map((i) => <li key={i}>{i}</li>)}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ product bento */

function Product() {
  return (
    <section id="product" className="scroll-mt-20 py-28">
      <div className="mx-auto max-w-[1200px] px-6">
        <Reveal className="max-w-[720px]">
          <Eyebrow>The product</Eyebrow>
          <h2 className="mt-3 font-serif text-[36px] font-black leading-[1.12] tracking-[-0.015em] sm:text-[48px]">
            Everything a bookkeeper wants. Nothing that gets in the way.
          </h2>
          <p className="mt-4 text-[17px] leading-[28px] text-[#5B6271]">
            Paynora is built on the rules accountants already trust, with the speed and polish you expect from modern software.
          </p>
        </Reveal>

        <div className="mt-14 grid gap-5 md:grid-cols-6">
          <Reveal className="md:col-span-4">
            <Tile dark className="h-full">
              <TileText dark title="A ledger that defends itself" body="Most software checks your entries in the app. Paynora also checks them in the database, so an unbalanced entry can't be saved, even by a bug." />
              <div className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-black/30 font-mono text-[12.5px] leading-[22px]">
                <div className="border-b border-white/10 px-4 py-2 text-[#8D92C2]">postgres · journal_entry_balanced</div>
                <div className="px-4 py-3">
                  <div className="text-[#9EA3CF]">INSERT entry #129: debit 500.00, credit 499.90</div>
                  <div className="text-[#FF8A8E]">ERROR: Journal entry is unbalanced: debits 50000 &lt;&gt; credits 49990</div>
                  <div className="mt-2 text-[#9EA3CF]">INSERT entry #129: debit 500.00, credit 500.00</div>
                  <div className="text-[#3FE0BA]">COMMIT · Entry #129 posted</div>
                </div>
              </div>
            </Tile>
          </Reveal>

          <Reveal className="md:col-span-2" delay={80}>
            <Tile className="h-full">
              <TileText title="Undo anything" body="Posted the wrong amount? One click posts a reversing entry. Your history stays complete for your accountant." />
              <div className="mt-6 grid gap-2 text-[13px]">
                <MiniRow n="#5" label="Software (posted by mistake)" badge="Reversed" tone="neutral" />
                <div className="pl-6 text-[#5B6271]">↳</div>
                <MiniRow n="#6" label="Reversal of entry #5" badge="Reversal" tone="warning" />
              </div>
            </Tile>
          </Reveal>

          <Reveal className="md:col-span-2">
            <Tile className="h-full">
              <TileText title="⌘K to anywhere" body="Jump to any report, account or action from the keyboard. No hunting through menus." />
              <div className="mt-6 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_8px_24px_rgba(14,19,48,0.08)]">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] px-3 py-2.5 text-[13px]">
                  <span>balance</span><span className="rounded border border-[#D1D5DB] px-1.5 font-mono text-[10px] text-[#5B6271]">⌘K</span>
                </div>
                <div className="p-1.5 text-[13px]">
                  <div className="flex justify-between rounded-md bg-[#E6E7FB] px-2.5 py-1.5 font-medium text-[#3B3FD8]"><span>Balance sheet</span><span className="text-[11px] text-[#5B6271]">Reports</span></div>
                  <div className="flex justify-between px-2.5 py-1.5"><span>Trial balance</span><span className="text-[11px] text-[#5B6271]">Reports</span></div>
                </div>
              </div>
            </Tile>
          </Reveal>

          <Reveal className="md:col-span-2" delay={80}>
            <Tile className="h-full">
              <TileText title="Every change, on the record" body="Who changed what, when, and what it was before. The audit log can't be edited by anyone." />
              <ul className="mt-6 grid gap-3 text-[13px]">
                {[
                  ["Posted journal entry #128 for 5,184.00", "Awais · 09:41"],
                  ["Changed Sam's role to Accountant", "Awais · 09:38"],
                  ["Closed the books through 30 Nov", "Sam · Yesterday"],
                ].map(([a, b]) => (
                  <li key={a} className="border-l-2 border-[#14C8A0] pl-3">
                    <div className="font-medium">{a}</div>
                    <div className="text-[#5B6271]">{b}</div>
                  </li>
                ))}
              </ul>
            </Tile>
          </Reveal>

          <Reveal className="md:col-span-2" delay={160}>
            <Tile className="h-full">
              <TileText title="Roles that make sense" body="Invite your accountant, your team or an investor, each with exactly the access they need." />
              <div className="mt-6 flex flex-wrap gap-2 text-[12px] font-semibold">
                {[
                  ["Owner", "bg-[#E6E7FB] text-[#3B3FD8]"],
                  ["Admin", "bg-[#E6E7FB] text-[#3B3FD8]"],
                  ["Accountant", "bg-[#D7F7EF] text-[#0A7D64]"],
                  ["Standard", "bg-[#EEF0F7] text-[#5B6271]"],
                  ["Read-only", "bg-[#EEF0F7] text-[#5B6271]"],
                ].map(([r, c]) => (
                  <span key={r} className={`rounded-md px-2.5 py-1 ${c}`}>{r}</span>
                ))}
              </div>
            </Tile>
          </Reveal>

          <Reveal className="md:col-span-3">
            <Tile className="h-full">
              <TileText title="Reports you can trust at a glance" body="Profit and loss, balance sheet and trial balance, built straight from the ledger, each with a built-in balance check." />
              <div className="mt-6 overflow-hidden rounded-xl border border-[#E5E7EB]">
                <Image src="/product/profit-and-loss.png" alt="A Paynora profit and loss report" width={2880} height={1800} className="h-[220px] w-full object-cover object-top" />
              </div>
            </Tile>
          </Reveal>

          <Reveal className="md:col-span-3" delay={80}>
            <Tile className="h-full overflow-hidden">
              <TileText title="Light by day, dark by night" body="A calm interface that follows your system theme, with numbers set in tabular figures so columns always line up." />
              <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-xl border border-[#E5E7EB] text-[13px]">
                <ThemeSample dark={false} />
                <ThemeSample dark />
              </div>
            </Tile>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function ThemeSample({ dark }: { dark: boolean }) {
  const bg = dark ? "#0B0F24" : "#FFFFFF", card = dark ? "#141A38" : "#F7F8FC", ink = dark ? "#EEF0FA" : "#111827", muted = dark ? "#A3A9C7" : "#5B6271";
  return (
    <div className="p-4" style={{ background: bg, color: ink }}>
      <div className="rounded-lg p-3" style={{ background: card }}>
        <div style={{ color: muted }}>Cash in bank</div>
        <div className="mt-1 text-[20px] font-semibold tabular-nums">$108,882.00</div>
        <div className="mt-3 flex h-10 items-end gap-1.5">
          {[40, 55, 48, 70, 62, 85].map((h, i) => (
            <span key={i} className="flex-1 rounded-t" style={{ height: `${h}%`, background: i % 2 ? "#14C8A0" : "#3B3FD8" }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ promises */

function Promises() {
  const items = [
    ["Your books always balance", "Debits equal credits on every entry, checked twice: in the app and in the database."],
    ["History is never rewritten", "Posted entries can't be edited or deleted. Corrections are new entries you can see."],
    ["Money is counted in cents", "Every amount is stored as a whole number of cents, so rounding errors can't creep in."],
    ["Closed periods stay closed", "Set a lock date after you file, and nobody can post into that period by accident."],
    ["You can see who did what", "Every change carries a name and a timestamp, with before and after values."],
  ];
  return (
    <section id="why" className="scroll-mt-20 border-y border-[#E5E7EB] bg-white py-28">
      <div className="mx-auto grid max-w-[1200px] gap-16 px-6 lg:grid-cols-[1fr_1.3fr]">
        <Reveal className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>Why Paynora</Eyebrow>
          <h2 className="mt-3 font-serif text-[36px] font-black leading-[1.12] tracking-[-0.015em] sm:text-[48px]">
            Five promises, kept by the software itself.
          </h2>
          <p className="mt-4 text-[17px] leading-[28px] text-[#5B6271]">
            Good intentions aren&apos;t a control. In Paynora, the rules accountants care about are built into how the
            system works, not left to habit.
          </p>
          <svg className="mt-10 hidden lg:block" width="320" height="140" viewBox="0 0 320 140" aria-hidden="true">
            {[20, 34, 52, 70, 92, 116, 140].map((h, i) => (
              <rect key={i} x={i * 46} y={140 - h} width="26" height={h} rx="13" fill={i === 6 ? "#3B3FD8" : "#14C8A0"} opacity={0.35 + i * 0.1} />
            ))}
          </svg>
        </Reveal>
        <ol className="grid gap-4">
          {items.map(([t, b], i) => (
            <Reveal key={t} delay={i * 60}>
              <li className="group flex gap-6 rounded-2xl border border-[#E5E7EB] bg-[#F7F8FC] p-7 transition-colors hover:border-[#3B3FD8]/30 hover:bg-white">
                <span className="font-serif text-[32px] font-black leading-none text-[#3B3FD8]/25 transition-colors group-hover:text-[#3B3FD8]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="font-serif text-[20px] font-bold leading-[28px]">{t}</h3>
                  <p className="mt-1.5 text-[15px] leading-[24px] text-[#5B6271]">{b}</p>
                </div>
              </li>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ security */

function Security() {
  const items = [
    ["Passwords", "Hashed with bcrypt. We never store or see the password itself."],
    ["Sessions", "Random tokens; only a SHA-256 fingerprint is kept on our side."],
    ["Access", "Five roles with per-area permissions, checked on every request."],
    ["Audit trail", "An append-only log of every change, with before and after values."],
    ["Locked periods", "A lock date protects filed periods from new or reversed entries."],
    ["Your data", "Kept in PostgreSQL with integrity rules that refuse bad data outright."],
  ];
  return (
    <section id="security" className="relative scroll-mt-20 overflow-hidden bg-[#0E1330] py-28 text-white">
      <div className="pn-grid-bg pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1200px] px-6">
        <Reveal className="max-w-[680px]">
          <Eyebrow dark>Security</Eyebrow>
          <h2 className="mt-3 font-serif text-[36px] font-black leading-[1.12] tracking-[-0.015em] sm:text-[48px]">
            Treated like the money it represents.
          </h2>
        </Reveal>
        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(([t, b], i) => (
            <Reveal key={t} delay={i * 50} className="h-full">
              <div className="h-full bg-[#0E1330] p-7">
                <div className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full bg-[#14C8A0]" />{t}</div>
                <p className="mt-2 text-[15px] leading-[24px] text-[#B9BDE3]">{b}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ roadmap */

function Roadmap() {
  const parts = [
    ["Part 1", "Foundation and ledger", "Accounts, journal entries, reports, roles, audit log, close the books.", "Live"],
    ["Part 2", "Sales and expenses", "Invoices, payments received, bills, vendors, expenses, sales tax and aging reports.", "Live"],
    ["Part 3", "Banking and reports", "Statement import, suggested categories and rules, receipts, reconciliation, cash flow and custom reports.", "Live"],
    ["Part 4", "Payroll and platform", "Payroll and pay stubs, projects and time tracking, a public API, signed webhooks, and an app that installs on your phone.", "Live"],
    ["Part 5", "Books and controls", "Estimates, credit notes, purchase orders, recurring transactions, inventory, multiple currencies, budgets, fixed assets, two-step login and CSV import.", "Live"],
    ["Part 6", "Sending and sharing", "Email invoices, reminders and statements, a private page for each customer, files attached to any document, daily exchange rates and password reset.", "Live"],
    ["Part 7", "Selling and inventory", "Your own sales channels, product details and shelf locations, mark as sold with fees and profit, CSV import, channel cards on the dashboard and selling reports.", "Live"],
  ];
  return (
    <section id="roadmap" className="scroll-mt-20 py-28">
      <div className="mx-auto max-w-[1200px] px-6">
        <Reveal className="max-w-[680px]">
          <Eyebrow>Roadmap</Eyebrow>
          <h2 className="mt-3 font-serif text-[36px] font-black leading-[1.12] tracking-[-0.015em] sm:text-[48px]">Built in the open, in seven parts.</h2>
        </Reveal>
        <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {parts.map(([p, t, b, s], i) => (
            <Reveal key={p} delay={i * 70} className="h-full">
              <div className={`relative h-full rounded-2xl border p-7 ${s === "Live" ? "border-[#3B3FD8] bg-white shadow-[0_12px_40px_rgba(59,63,216,0.12)]" : "border-[#E5E7EB] bg-white"}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#5B6271]">{p}</span>
                  <span className={`rounded-md px-2 py-0.5 text-[12px] font-semibold ${s === "Live" ? "bg-[#D7F7EF] text-[#0A7D64]" : s === "Next" ? "bg-[#E6E7FB] text-[#3B3FD8]" : "bg-[#EEF0F7] text-[#5B6271]"}`}>{s}</span>
                </div>
                <h3 className="mt-4 font-serif text-[20px] font-bold leading-[28px]">{t}</h3>
                <p className="mt-2 text-[15px] leading-[24px] text-[#5B6271]">{b}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ final cta + footer */

function FinalCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="px-6 pb-28">
      <Reveal>
        <div className="relative mx-auto max-w-[1200px] overflow-hidden rounded-[28px] bg-[#3B3FD8] px-8 py-20 text-center text-white sm:px-16">
          <svg className="pointer-events-none absolute bottom-0 right-0 opacity-30" width="520" height="260" viewBox="0 0 520 260" aria-hidden="true">
            {[30, 54, 80, 110, 146, 188, 236].map((h, i) => (
              <rect key={i} x={40 + i * 68} y={260 - h} width="36" height={h + 20} rx="18" fill="#14C8A0" />
            ))}
          </svg>
          <h2 className="relative mx-auto max-w-[760px] font-serif text-[40px] font-black leading-[1.08] tracking-[-0.02em] sm:text-[56px]">
            Your books, finally calm.
          </h2>
          <p className="relative mx-auto mt-4 max-w-[520px] text-[17px] leading-[28px] text-[#E6E7FB]">
            Set up your company in two minutes and post your first balanced entry today.
          </p>
          <div className="relative mt-9 flex flex-wrap justify-center gap-3">
            <Link href={signedIn ? "/dashboard" : "/signup"} className="pn-btn h-12 rounded-xl bg-white px-6 text-[15px] text-[#0E1330] hover:bg-[#E6E7FB]">
              {signedIn ? "Open your dashboard →" : "Create your free account →"}
            </Link>
            {!signedIn && (
              <Link href="/login" className="pn-btn h-12 rounded-xl border border-white/30 px-6 text-[15px] text-white hover:bg-white/10">Log in</Link>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-[#E5E7EB] bg-white">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-4 px-6 py-10 text-[14px] text-[#5B6271] md:flex-row">
        <span className="flex items-center gap-2 font-bold text-[#111827]"><LogoMark size={22} /> paynora</span>
        <nav className="flex gap-6" aria-label="Footer">
          <a href="#product" className="hover:text-[#111827]">Product</a>
          <a href="#security" className="hover:text-[#111827]">Security</a>
          <Link href="/login" className="hover:text-[#111827]">Log in</Link>
          <Link href="/signup" className="hover:text-[#111827]">Sign up</Link>
        </nav>
        <span>© {new Date().getFullYear()} Paynora</span>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ bits */

function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={`text-[13px] font-semibold uppercase tracking-[0.14em] ${dark ? "text-[#14C8A0]" : "text-[#3B3FD8]"}`}>{children}</p>
  );
}

function Tile({ children, className = "", dark }: { children: React.ReactNode; className?: string; dark?: boolean }) {
  return (
    <div className={`rounded-2xl border p-8 ${dark ? "border-white/10 bg-[#0E1330] text-white" : "border-[#E5E7EB] bg-white"} ${className}`} style={dark ? undefined : { color: INK }}>
      {children}
    </div>
  );
}

function TileText({ title, body, dark }: { title: string; body: string; dark?: boolean }) {
  return (
    <>
      <h3 className="font-serif text-[22px] font-bold leading-[30px]">{title}</h3>
      <p className={`mt-2 max-w-[520px] text-[15px] leading-[24px] ${dark ? "text-[#B9BDE3]" : "text-[#5B6271]"}`}>{body}</p>
    </>
  );
}

function MiniRow({ n, label, badge, tone }: { n: string; label: string; badge: string; tone: "neutral" | "warning" }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[#E5E7EB] px-3 py-2.5">
      <span className="font-mono text-[12px] text-[#5B6271]">{n}</span>
      <span className="flex-1 truncate font-medium">{label}</span>
      <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${tone === "warning" ? "bg-[#FFF1D6] text-[#8A5300]" : "bg-[#EEF0F7] text-[#5B6271]"}`}>{badge}</span>
    </div>
  );
}
