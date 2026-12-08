import { NextResponse } from "next/server";

/** The start form is a plain GET; send it on to the account's reconcile screen. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const account = u.searchParams.get("account") ?? "";
  const q = new URLSearchParams({ date: u.searchParams.get("date") ?? "", balance: u.searchParams.get("balance") ?? "" });
  return NextResponse.redirect(new URL(`/banking/reconcile/${encodeURIComponent(account)}?${q}`, u));
}
