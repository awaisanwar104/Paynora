import { apiRoute } from "@/lib/integrations/api";
import { getReport } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx, p) => getReport(ctx, p.kind));
