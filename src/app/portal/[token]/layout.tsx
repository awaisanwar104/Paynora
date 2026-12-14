import { notFound } from "next/navigation";
import { portalCustomer } from "@/lib/portal";

export const metadata = { title: "Your account", robots: { index: false, follow: false } };

export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await portalCustomer(token);
  if (!c) notFound();
  return (
    <div className="min-h-screen bg-sunken">
      <header className="border-b border-line bg-surface print:hidden">
        <div className="mx-auto flex max-w-[900px] items-center justify-between px-6 py-4">
          <a href={`/portal/${token}`} className="text-[18px] font-semibold">{c.company.name}</a>
          <span className="text-[14px] text-muted">{c.displayName}</span>
        </div>
      </header>
      <main className="mx-auto max-w-[900px] px-6 py-8 print:p-0">{children}</main>
      <footer className="pb-8 text-center text-[12px] text-muted print:hidden">This private page shows your account with {c.company.name}. Don&apos;t share the link. Powered by Paynora.</footer>
    </div>
  );
}
