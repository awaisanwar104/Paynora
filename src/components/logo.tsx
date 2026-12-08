export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#3B3FD8" />
      <path d="M16 44c8 0 10-8 16-14s10-8 16-8" fill="none" stroke="#14C8A0" strokeWidth="6" strokeLinecap="round" />
      <path d="M40 16h10v10" fill="none" stroke="#14C8A0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark />
      <span className="text-[20px] font-bold tracking-tight">paynora</span>
    </span>
  );
}
