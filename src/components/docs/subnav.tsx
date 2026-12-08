"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Tabs across the top of a section (Sales, Expenses). The first tab matches only its exact path. */
export function SubNav({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Section" className="mb-6 flex gap-1 border-b border-line">
      {tabs.map((t, i) => {
        const active = i === 0
          ? path === t.href || (path.startsWith(t.href + "/") && !tabs.slice(1).some((o) => path.startsWith(o.href)))
          : path === t.href || path.startsWith(t.href + "/");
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
