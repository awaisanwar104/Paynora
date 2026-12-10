const STYLE = { PENDING: ["pn-badge-info", "Pending"], ACCEPTED: ["pn-badge-success", "Accepted"], DECLINED: ["pn-badge-neutral", "Declined"], INVOICED: ["pn-badge-success", "Invoiced"] } as const;

export function EstimateBadge({ status }: { status: keyof typeof STYLE }) {
  const [cls, label] = STYLE[status];
  return <span className={`pn-badge ${cls}`}>{label}</span>;
}
