import { createHash, timingSafeEqual } from "node:crypto";
import { runScheduled } from "@/lib/recurring/service";
import { refreshAllRates } from "@/lib/currencies/auto";

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Called by the hourly scheduled function. Needs `Authorization: Bearer <CRON_SECRET>`. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 16 || !timingSafeEqual(digest(given), digest(secret))) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  // Rates first, so documents created by recurring templates today use today's rate.
  const rates = await refreshAllRates();
  const result = await runScheduled();
  return Response.json({ ...result, failed: [...rates.failed, ...result.failed], ratesRefreshed: rates.refreshed });
}
