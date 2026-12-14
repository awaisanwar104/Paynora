import { SubNav } from "@/components/docs/subnav";

export default function ExpensesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubNav tabs={[
        { href: "/expenses", label: "Bills" },
        { href: "/expenses/spend", label: "Expenses" },
        { href: "/expenses/purchase-orders", label: "Purchase orders" },
        { href: "/expenses/credits", label: "Vendor credits" },
        { href: "/expenses/payments", label: "Bill payments", match: ["/expenses/pay"] },
        { href: "/expenses/vendors", label: "Vendors" },
      ]} />
      {children}
    </>
  );
}
