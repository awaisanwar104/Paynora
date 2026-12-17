import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { INVENTORY_FIELDS } from "@/lib/inventory/import";
import { stockSourceAccounts } from "@/lib/inventory/selling";
import { InventoryImport } from "./wizard";

export const metadata = { title: "Import & export inventory" };

export default async function InventoryImportPage() {
  const ctx = await requirePermission("ledger.view");
  const canPost = ctx.can("ledger.post");
  const sources = canPost ? await stockSourceAccounts(ctx.company.id) : [];
  return (
    <>
      <PageHeader title="Import & export" description="Bring in a spreadsheet of stock, or download yours to edit and upload again." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="pn-card p-6" aria-labelledby="imp-h">
          <h2 id="imp-h" className="mb-4 text-[18px] font-semibold">Import from CSV</h2>
          {canPost ? (
            <InventoryImport fields={INVENTORY_FIELDS.map((f) => ({ key: f.key, label: f.label, required: f.required }))} sources={sources.map((s) => ({ id: s.id, label: `${s.code} ${s.name}` }))} />
          ) : <p className="text-muted">You can view inventory but not import it.</p>}
        </section>
        <aside className="grid content-start gap-4">
          <div className="pn-card p-5">
            <h2 className="mb-2 text-[16px] font-semibold">Example file</h2>
            <p className="mb-3 text-[13px] text-muted">Two sample rows showing every column. Channels are separated with semicolons.</p>
            <a href="/inventory/example.csv" className="pn-btn pn-btn-secondary pn-btn-sm">Download example</a>
          </div>
          <div className="pn-card p-5">
            <h2 className="mb-2 text-[16px] font-semibold">Export</h2>
            <p className="mb-3 text-[13px] text-muted">The same columns as the import, so you can edit in a spreadsheet and upload with &ldquo;Update their details&rdquo;.</p>
            <div className="flex flex-wrap gap-2">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a CSV download, not a page */}
              <a href="/inventory/export" className="pn-btn pn-btn-secondary pn-btn-sm">Export in-stock items</a>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a CSV download, not a page */}
              <a href="/inventory/export?archived=1" className="pn-btn pn-btn-ghost pn-btn-sm">Include archived</a>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
