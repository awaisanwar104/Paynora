"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ApiScope } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { createApiKey, revokeApiKey } from "@/lib/integrations/api-keys";
import { createEndpoint, deleteEndpoint, retryDelivery, sendTest, setEndpointActive } from "@/lib/integrations/webhooks";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export type KeyState = (NonNullable<FormState> & { key?: string }) | undefined;

export async function createKeyAction(_: KeyState, form: FormData): Promise<KeyState> {
  const ctx = await requirePermission("api.manage");
  try {
    const { key } = await createApiKey(ctx.company.id, ctx.actor, { name: str(form, "name"), scope: (str(form, "scope") === "WRITE" ? "WRITE" : "READ") as ApiScope });
    revalidatePath("/settings/api");
    // Shown once, in this response only.
    return { ok: "Key created. Copy it now: you won't see it again.", key };
  } catch (e) {
    return toFormError(e);
  }
}

export async function revokeKeyAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("api.manage");
  try {
    await revokeApiKey(ctx.company.id, ctx.actor, str(form, "id"));
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/api");
  return { ok: "Key revoked." };
}

export type HookState = (NonNullable<FormState> & { secret?: string }) | undefined;

export async function createHookAction(_: HookState, form: FormData): Promise<HookState> {
  const ctx = await requirePermission("api.manage");
  let id: string;
  try {
    const events = form.getAll("events").map(String);
    const custom = str(form, "custom").split(/[\s,]+/).filter(Boolean);
    id = (await createEndpoint(ctx.company.id, ctx.actor, { url: str(form, "url"), events: [...events, ...custom] })).id;
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath("/settings/webhooks");
  redirect(`/settings/webhooks/${id}?created=1`);
}

export async function hookOpAction(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await requirePermission("api.manage");
  const id = str(form, "id");
  const op = str(form, "op");
  try {
    if (op === "test") {
      const d = await sendTest(ctx.company.id, id);
      revalidatePath(`/settings/webhooks/${id}`);
      return d.status === "SUCCEEDED" ? { ok: `Test event delivered (${d.responseCode}).` } : { error: d.error ?? "The test event wasn't delivered." };
    }
    if (op === "pause" || op === "resume") await setEndpointActive(ctx.company.id, ctx.actor, id, op === "resume");
    else if (op === "retry") {
      const d = await retryDelivery(ctx.company.id, str(form, "deliveryId"));
      revalidatePath(`/settings/webhooks/${id}`);
      return d.status === "SUCCEEDED" ? { ok: "Delivered." } : { error: d.error ?? "Still failing." };
    } else if (op === "delete") {
      await deleteEndpoint(ctx.company.id, ctx.actor, id);
      revalidatePath("/settings/webhooks");
      redirect("/settings/webhooks?deleted=1");
    } else return { error: "Unknown action." };
  } catch (e) {
    return toFormError(e);
  }
  revalidatePath(`/settings/webhooks/${id}`);
  return { ok: op === "pause" ? "Paused." : "Turned on." };
}
