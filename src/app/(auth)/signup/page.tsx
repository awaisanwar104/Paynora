import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Create your account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  if (await getSession()) redirect("/dashboard");
  return (
    <>
      <h1 className="text-[28px] leading-[38px]">Create your account</h1>
      <p className="mt-2 text-muted">Set up your books in a couple of minutes.</p>
      <SignupForm email={email && email.length < 200 ? email : undefined} />
      <p className="mt-6 text-muted">
        Already have an account?{" "}
        <Link className="font-semibold text-brand-text hover:underline" href="/login">Log in</Link>
      </p>
    </>
  );
}
