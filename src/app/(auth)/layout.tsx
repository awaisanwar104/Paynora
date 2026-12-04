import Link from "next/link";
import { Logo } from "@/components/logo";
import { BalanceDemo } from "@/components/landing/balance-demo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
      <section className="flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Paynora home"><Logo /></Link>
          <Link href="/" className="pn-btn pn-btn-ghost pn-btn-sm">← Back to home</Link>
        </div>
        <div className="mx-auto my-auto w-full max-w-[400px] py-12">{children}</div>
        <p className="text-center text-[12px] text-muted">Protected by bcrypt password hashing and secure sessions.</p>
      </section>
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0E1330] p-12 text-white lg:flex">
        <div className="pn-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -right-40 -top-40 h-[620px] w-[620px] rounded-full opacity-60 blur-3xl"
          style={{ background: "radial-gradient(closest-side, rgba(59,63,216,0.6), transparent)" }}
          aria-hidden="true"
        />
        <div className="relative">
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#14C8A0]">Paynora</p>
          <h2 className="mt-4 max-w-[480px] font-serif text-[44px] font-black leading-[1.08] tracking-[-0.02em]">
            Books that balance. Every time.
          </h2>
          <p className="mt-4 max-w-[440px] text-[16px] leading-[26px] text-[#B9BDE3]">
            Double-entry enforced by the database, a full audit trail, and undo for every correction.
          </p>
        </div>
        <div className="relative flex justify-center py-10">
          <div className="pn-float"><BalanceDemo /></div>
        </div>
        <ul className="relative grid grid-cols-3 gap-4 border-t border-white/10 pt-6 text-[13px] text-[#B9BDE3]">
          <li><span className="block font-semibold text-white">Undo anything</span>Reversals keep history</li>
          <li><span className="block font-semibold text-white">Audit log</span>Every change recorded</li>
          <li><span className="block font-semibold text-white">⌘K</span>Jump anywhere</li>
        </ul>
      </aside>
    </main>
  );
}
