import Link from "next/link";
import { readReset } from "@/lib/password-reset";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Choose a new password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const r = await readReset(token);
  if (!r) {
    return (
      <>
        <h1 className="text-[28px] leading-[38px]">This link doesn&apos;t work any more</h1>
        <p className="mt-2 text-muted">Reset links work once, for one hour.</p>
        <p className="mt-6"><Link className="pn-btn pn-btn-primary" href="/forgot-password">Ask for a new link</Link></p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-[28px] leading-[38px]">Choose a new password</h1>
      <p className="mt-2 text-muted">For {r.user.email}. You&apos;ll be logged out everywhere else.</p>
      <ResetForm token={token} />
    </>
  );
}
