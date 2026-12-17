import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { exportInventoryCsv } from "@/lib/inventory/import";

export async function GET(req: Request) {
  const ctx = await requirePermission("ledger.view");
  const all = new URL(req.url).searchParams.get("archived") === "1";
  return new NextResponse(await exportInventoryCsv(ctx.company.id, all), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="inventory-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
