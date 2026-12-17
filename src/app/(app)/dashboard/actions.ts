"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireCompany } from "@/lib/auth";
import type { FormState } from "@/components/form";

/** Show or hide one channel card on this browser's dashboard. */
export async function toggleChannelCardAction(_: FormState, f: FormData): Promise<FormState> {
  await requireCompany();
  const id = String(f.get("id") ?? "");
  const jar = await cookies();
  const hidden = new Set((jar.get("pn_dash_hide")?.value ?? "").split(",").filter(Boolean));
  if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
  jar.set("pn_dash_hide", [...hidden].slice(0, 100).join(","), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  revalidatePath("/dashboard");
  return { ok: "Saved." };
}
