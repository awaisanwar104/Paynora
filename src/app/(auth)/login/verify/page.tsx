import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { VerifyForm } from "./verify-form";

export const metadata = { title: "Enter your code" };

export default async function VerifyPage() {
  if (!(await cookies()).get("pn_login_challenge")) redirect("/login");
  return (
    <>
      <h1 className="text-[28px] leading-[38px]">Enter your code</h1>
      <p className="mt-2 text-muted">Open your authenticator app and type the 6-digit code for Paynora. Lost your phone? Use one of your recovery codes.</p>
      <VerifyForm />
      <p className="mt-6 text-muted"><Link className="font-semibold text-brand-text hover:underline" href="/login">Back to log in</Link></p>
    </>
  );
}
