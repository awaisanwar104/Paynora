import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const sp = await searchParams;
  if (await getSession()) redirect("/dashboard");
  return (
    <>
      <h1 className="text-[28px] leading-[38px]">Welcome back</h1>
      <p className="mt-2 text-muted">Log in to your Paynora account.</p>
      {sp.reset && <p role="status" className="pn-alert pn-alert-success mt-6">Password changed. Log in with your new password.</p>}
      <LoginForm />
      <p className="mt-6 text-muted">
        New to Paynora?{" "}
        <Link className="font-semibold text-brand-text hover:underline" href="/signup">
          Create an account
        </Link>
      </p>
    </>
  );
}
