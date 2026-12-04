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
    ...(ctx.can("audit.view") ? [{ label: "Audit log", href: "/audit", group: "Go to", keywords: "history changes" }] : []),
    { label: "Company settings", href: "/settings", group: "Settings", keywords: "lock date close books" },
    { label: "Team and roles", href: "/settings/team", group: "Settings", keywords: "users invite members" },
    { label: "Switch company", href: "/companies", group: "Settings" },
    ...(ctx.can("ledger.post") ? [{ label: "New journal entry", href: "/journal/new", group: "Create", keywords: "add post" }] : []),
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
