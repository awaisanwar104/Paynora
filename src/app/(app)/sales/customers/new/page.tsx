import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { ContactForm } from "@/components/docs/contact-form";
import { saveCustomerAction } from "../../actions";

export const metadata = { title: "New customer" };

export default async function NewCustomerPage() {
  const ctx = await requirePermission("ledger.post");
  return (
    <div className="max-w-[720px]">
      <PageHeader title="New customer" />
      <div className="pn-card p-6">
        <ContactForm action={saveCustomerAction} kind="customer" defaultTerms={ctx.company.defaultTerms} home={ctx.company.currency} submitLabel="Create customer" />
      </div>
    </div>
  );
}
