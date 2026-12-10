import { apiRoute } from "@/lib/integrations/api";
import { getInvoice } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx, p) => getInvoice(ctx, p.id));
