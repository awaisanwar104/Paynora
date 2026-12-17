import { SubNav } from "@/components/docs/subnav";

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubNav tabs={[
        { href: "/inventory", label: "Items" },
        { href: "/inventory/sold", label: "Sold" },
        { href: "/inventory/reports", label: "Reports" },
        { href: "/inventory/import", label: "Import & export" },
        { href: "/inventory/channels", label: "Sales channels" },
      ]} />
      {children}
    </>
  );
}
