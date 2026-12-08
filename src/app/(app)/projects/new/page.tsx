import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { ProjectForm } from "../project-form";

export const metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const customers = await db.customer.findMany({ where: { companyId: ctx.company.id, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } });
  return (
    <div className="max-w-[820px]">
      <PageHeader title="New project" />
      <ProjectForm customers={customers} customerId={sp.customer} />
    </div>
  );
}
