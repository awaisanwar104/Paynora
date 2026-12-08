import { SubNav } from "@/components/docs/subnav";

export default function SalesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubNav tabs={[
        { href: "/sales", label: "Invoices" },
        { href: "/sales/payments", label: "Payments" },
        { href: "/sales/customers", label: "Customers" },
        { href: "/sales/items", label: "Products & services" },
      ]} />
      {children}
    </>
  );
}
