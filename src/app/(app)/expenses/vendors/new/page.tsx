import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { ContactForm } from "@/components/docs/contact-form";
import { saveVendorAction } from "../../actions";

export const metadata = { title: "New vendor" };

export default async function NewCustomerPage() {
  const ctx = await requirePermission("ledger.post");
  return (
    <div className="max-w-[720px]">
      <PageHeader title="New vendor" />
      <div className="pn-card p-6">
        <ContactForm action={saveVendorAction} kind="vendor" defaultTerms={ctx.company.defaultTerms} home={ctx.company.currency} submitLabel="Create vendor" />
      </div>
    </div>
  );
}
