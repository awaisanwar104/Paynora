"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Tab = { href: string; label: string; match?: string[] };

/** Tabs across the top of a section (Sales, Expenses). The first tab owns any sub-path no other tab claims. */
export function SubNav({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  const owns = (t: Tab) => [t.href, ...(t.match ?? [])].some((h) => path === h || path.startsWith(h + "/"));
  return (
    <nav aria-label="Section" className="mb-6 flex gap-1 overflow-x-auto whitespace-nowrap border-b border-line">
      {tabs.map((t, i) => {
        const active = i === 0 ? owns(t) && !tabs.slice(1).some(owns) : owns(t);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 pb-2.5 pt-1 font-medium transition-colors ${active ? "border-brand text-brand-text" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
