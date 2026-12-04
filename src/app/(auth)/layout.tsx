import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen grid lg:grid-cols-2">
      <section className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-[400px]">
          <Logo className="mb-10" />
          {children}
        </div>
      </section>
      <aside className="hidden lg:flex flex-col justify-end bg-midnight p-12 text-on-midnight relative overflow-hidden">
        <svg className="absolute right-0 top-16" width="420" height="320" viewBox="0 0 420 320" aria-hidden="true">
          {[24, 40, 64, 88, 120, 160, 208].map((h, i) => (
            <rect key={i} x={40 + i * 52} y={280 - h} width="28" height={h} rx="14" fill="#14C8A0" opacity={0.35 + i * 0.1} />
          ))}
        </svg>
        <h2 className="text-[40px] leading-[52px] font-black max-w-md">Books that balance. Every time.</h2>
        <p className="mt-4 max-w-md text-on-midnight-muted">
          Double-entry accounting with a ledger that can&apos;t go out of balance, a full audit trail, and undo for
          every correction.
        </p>
      </aside>
    </main>
  );
}
