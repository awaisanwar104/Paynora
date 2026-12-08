import type { DocState } from "@/lib/documents/calc";

const STYLE: Record<DocState, [string, string]> = {
  OPEN: ["pn-badge-info", "Open"],
  PARTIAL: ["pn-badge-warning", "Partly paid"],
  OVERDUE: ["pn-badge-danger", "Overdue"],
  PAID: ["pn-badge-success", "Paid"],
  VOID: ["pn-badge-neutral", "Void"],
};

export function StatusBadge({ state }: { state: DocState }) {
  const [cls, label] = STYLE[state];
  return <span className={`pn-badge ${cls}`}>{label}</span>;
}

export function PostedBadge({ status }: { status: string }) {
  return status === "VOID" ? <span className="pn-badge pn-badge-neutral">Void</span> : <span className="pn-badge pn-badge-success">Posted</span>;
}
