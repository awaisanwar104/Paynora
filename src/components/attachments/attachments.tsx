import { listAttachments, type AttachmentKind } from "@/lib/attachments";
import { ActionForm } from "@/components/docs/action-form";
import { deleteAttachmentAction } from "@/app/attachment-actions";
import { AttachmentUpload } from "./upload-form";

const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Files attached to a document, with upload and remove for people who can post. */
export async function Attachments({ companyId, kind, id, canEdit }: { companyId: string; kind: AttachmentKind; id: string; canEdit: boolean }) {
  const files = await listAttachments(companyId, kind, id);
  return (
    <section className="pn-card grid gap-3 p-4 print:hidden" aria-labelledby={`att-h-${id}`} data-testid="attachments">
      <h2 id={`att-h-${id}`} className="text-[15px] font-semibold">Attachments{files.length > 0 && ` (${files.length})`}</h2>
      {files.length === 0 ? <p className="text-[14px] text-muted">No files attached.</p> : (
        <ul className="grid gap-1">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
              <span><a className="text-brand-text underline" href={`/api/attachments/${f.id}`} target="_blank" rel="noreferrer">{f.fileName}</a> <span className="text-muted">· {size(f.size)}</span></span>
              {canEdit && <ActionForm inline action={deleteAttachmentAction} hidden={{ attachmentId: f.id }} button="Remove" pending="Removing…" confirmText={`Remove ${f.fileName}?`} className="pn-btn pn-btn-ghost" />}
            </li>
          ))}
        </ul>
      )}
      {canEdit && <AttachmentUpload kind={kind} id={id} />}
    </section>
  );
}
