"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "./logo";

export interface NavItem { href: string; label: string; soon?: string }

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/banking", label: "Banking" },
  { href: "/sales", label: "Sales" },
  { href: "/expenses", label: "Expenses" },
  { href: "/inventory", label: "Inventory" },
  { href: "/projects", label: "Projects" },
  { href: "/time", label: "Time" },
  { href: "/payroll", label: "Payroll" },
  { href: "/recurring", label: "Recurring" },
  { href: "/assets", label: "Fixed assets" },
  { href: "/mileage", label: "Mileage" },
  { href: "/reports", label: "Reports" },
  { href: "/taxes", label: "Taxes" },
  { href: "/accounts", label: "Chart of accounts" },
  { href: "/journal", label: "Journal entries" },
  { href: "/audit", label: "Audit log" },
  { href: "/settings", label: "Settings" },
];

export function Sidebar({ hidden = [], onNavigate }: { hidden?: string[]; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex h-full flex-col gap-0.5 overflow-y-auto bg-midnight px-3 py-4 text-on-midnight-muted" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) onNavigate?.(); }}>
      <Link href="/dashboard" className="mb-4 flex items-center gap-2 px-2 text-[19px] font-bold tracking-tight text-on-midnight">
        <LogoMark size={26} /> paynora
      </Link>
      {NAV.filter((n) => !hidden.includes(n.href)).map((n) => {
        const active = path === n.href || path.startsWith(n.href + "/");
        if (n.soon) {
          return (
            <span key={n.href} className="flex h-9 items-center justify-between rounded-md px-3 opacity-60" title={`Coming in ${n.soon}`}>
              {n.label}
              <span className="text-[11px] font-semibold uppercase tracking-wide">Soon</span>
            </span>
          );
        }
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`flex h-9 items-center rounded-md px-3 font-medium transition-colors ${
              active ? "bg-brand text-white" : "hover:bg-white/5 hover:text-on-midnight"
            }`}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
