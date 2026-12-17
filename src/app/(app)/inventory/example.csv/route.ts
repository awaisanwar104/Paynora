import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { EXAMPLE_CSV } from "@/lib/inventory/import";

export async function GET() {
  await requirePermission("ledger.view");
  return new NextResponse(EXAMPLE_CSV, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="inventory-example.csv"' },
  });
}
