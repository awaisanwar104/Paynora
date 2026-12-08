import { formatAmount } from "@/lib/money";

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] leading-[38px]">{title}</h1>
        {description && <p className="mt-1 text-muted">{description}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

/** An amount with currency, tabular figures, red when negative. */
export function Money({ minor, currency, className = "" }: { minor: bigint; currency: string; className?: string }) {
  return (
    <span className={`tabular-nums ${minor < 0n ? "text-danger" : ""} ${className}`}>
      {formatAmount(minor, currency, { symbol: true })}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="pn-card px-6 py-12 text-center">
      <h2 className="text-[20px] leading-[30px]">{title}</h2>
      {children && <div className="mx-auto mt-2 max-w-md text-muted">{children}</div>}
    </div>
  );
}
