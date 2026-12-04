import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Logo } from "@/components/logo";
import { CompanyForm } from "./company-form";

export const metadata = { title: "Set up your company" };

export default async function OnboardingPage() {
  const s = await requireUser();
  const hasCompanies = (await db.membership.count({ where: { userId: s.userId } })) > 0;
  return (
    <main className="min-h-screen px-6 py-12">
      <div className="mx-auto max-w-[560px]">
        <div className="flex items-center justify-between mb-10">
          <Logo />
          {hasCompanies && <Link href="/dashboard" className="pn-btn pn-btn-ghost">Back to dashboard</Link>}
        </div>
        <p className="text-muted font-medium">Step 1 of 1</p>
        <h1 className="mt-1 text-[28px] leading-[38px]">Tell us about your business</h1>
        <p className="mt-2 text-muted">
          We&apos;ll set up a chart of accounts that fits your industry. You can change any of this later.
        </p>
        <div className="pn-card mt-8 p-6">
          <CompanyForm />
        </div>
      </div>
    </main>
  );
}
