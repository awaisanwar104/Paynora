import { apiRoute } from "@/lib/integrations/api";
import { getCustomer } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx, p) => getCustomer(ctx, p.id));
