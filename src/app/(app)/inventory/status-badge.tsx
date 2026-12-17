import { STATUS_LABEL, type ItemStatus } from "@/lib/inventory/selling";

const TONE: Record<ItemStatus, string> = {
  IN_STOCK: "bg-sunken text-ink",
  LISTED: "bg-brand-soft text-brand-text",
  RESERVED: "bg-warning-soft text-warning",
  SOLD: "bg-success-soft text-success",
  OUT: "bg-sunken text-muted",
  ARCHIVED: "bg-sunken text-muted",
};

export function StatusBadge({ status }: { status: ItemStatus }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-[12px] font-semibold ${TONE[status]}`} data-status={status}>{STATUS_LABEL[status]}</span>;
}
