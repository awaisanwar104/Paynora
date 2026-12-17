import Link from "next/link";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-[28px] leading-[38px]">Forgot your password?</h1>
      <p className="mt-2 text-muted">Enter your email and we&apos;ll send you a link to choose a new one.</p>
      <ForgotForm />
      <p className="mt-6 text-muted"><Link className="font-semibold text-brand-text hover:underline" href="/login">Back to log in</Link></p>
    </>
  );
}
