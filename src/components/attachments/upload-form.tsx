"use client";
import { useActionState, useEffect, useRef } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { uploadAttachmentAction } from "@/app/attachment-actions";

export function AttachmentUpload({ kind, id }: { kind: string; id: string }) {
  const [state, action] = useActionState(uploadAttachmentAction, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-2">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <label className="pn-label" htmlFor={`att-${id}`}>Attach a file</label>
      <div className="flex flex-wrap items-center gap-2">
        <input className="pn-input max-w-xs" type="file" id={`att-${id}`} name="file" required
          accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,image/heic,text/plain,text/csv,.docx,.xlsx,.doc,.xls,.zip" />
        <SubmitButton className="pn-btn pn-btn-secondary" pendingText="Uploading…">Attach</SubmitButton>
      </div>
      <p className="text-[12px] text-muted">PDF, photo, Word, Excel, CSV or zip, up to 5 MB.</p>
      <FormMessage state={state} />
    </form>
  );
}
