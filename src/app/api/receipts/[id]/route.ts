import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";

/** Serve a receipt file to members of the company that owns it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const r = await db.receipt.findFirst({ where: { id, companyId: ctx.company.id }, select: { data: true, mimeType: true, fileName: true } });
  if (!r) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(r.data), {
    headers: {
      "Content-Type": r.mimeType,
      "Content-Disposition": `inline; filename="${r.fileName.replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
