import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";

const INLINE = /^(application\/pdf|image\/(png|jpeg|webp|gif))$/;

/** Serve an attached file to members of the company that owns it. Only images and PDFs open in the browser; the rest download. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const a = await db.attachment.findFirst({ where: { id, companyId: ctx.company.id }, select: { data: true, mimeType: true, fileName: true } });
  if (!a) return new NextResponse("Not found", { status: 404 });
  const inline = INLINE.test(a.mimeType);
  return new NextResponse(new Uint8Array(a.data), {
    headers: {
      "Content-Type": inline ? a.mimeType : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${a.fileName.replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
