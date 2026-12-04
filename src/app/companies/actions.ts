"use server";
import { redirect } from "next/navigation";
import { setActiveCompany } from "@/lib/auth";

export async function switchCompanyAction(form: FormData) {
  await setActiveCompany(String(form.get("companyId")));
  redirect("/dashboard");
}
