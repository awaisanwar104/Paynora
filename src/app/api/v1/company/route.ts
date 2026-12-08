import { apiRoute } from "@/lib/integrations/api";
import { getCompany } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => getCompany(ctx));
