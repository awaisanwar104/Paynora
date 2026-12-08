import { SubNav } from "@/components/docs/subnav";

export default function BankingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubNav tabs={[
        { href: "/banking", label: "Transactions", match: ["/banking/import"] },
        { href: "/banking/rules", label: "Rules" },
        { href: "/banking/reconcile", label: "Reconcile" },
        { href: "/banking/receipts", label: "Receipts" },
      ]} />
      {children}
    </>
  );
}
