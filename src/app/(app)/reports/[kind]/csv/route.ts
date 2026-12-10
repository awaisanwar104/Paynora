import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { buildReport, isReportKind, REPORT_PERMISSION, reportCsv, type Params } from "@/lib/reports/build";

export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isReportKind(kind)) return new NextResponse("Not found", { status: 404 });
  const ctx = await requirePermission(REPORT_PERMISSION[kind] ?? "ledger.view");
  const p = Object.fromEntries(new URL(req.url).searchParams) as Params;
  const report = await buildReport(kind, ctx.company, p);
  const file = `${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(reportCsv(report, ctx.company.currency), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" },
  });
}
