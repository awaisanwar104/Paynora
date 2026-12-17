"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { addAttachment, attachmentHref, deleteAttachment, isAttachmentKind } from "@/lib/attachments";

export async function uploadAttachmentAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const kind = String(form.get("kind") ?? "");
  const id = String(form.get("id") ?? "");
  const file = form.get("file");
  if (!isAttachmentKind(kind)) return { error: "Files can't be attached here." };
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  try {
    await addAttachment(ctx.company.id, ctx.actor, kind, id, { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath(attachmentHref(kind, id));
  return { ok: `Attached ${file.name}.` };
}

export async function deleteAttachmentAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const a = await deleteAttachment(ctx.company.id, ctx.actor, String(form.get("attachmentId") ?? ""));
    if (isAttachmentKind(a.entityType)) revalidatePath(attachmentHref(a.entityType, a.entityId));
    return { ok: `Removed ${a.fileName}.` };
  } catch (e) {
    return toFormError(e);
  }
}
