import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { soldCsv } from "@/lib/inventory/import";

export async function GET(req: Request) {
  const ctx = await requirePermission("ledger.view");
  const p = Object.fromEntries(new URL(req.url).searchParams);
  return new NextResponse(await soldCsv(ctx.company.id, p), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sold-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
