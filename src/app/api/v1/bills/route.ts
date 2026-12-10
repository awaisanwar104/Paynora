import { apiRoute } from "@/lib/integrations/api";
import { listBills } from "@/lib/integrations/resources";

export const dynamic = "force-dynamic";

export const GET = apiRoute(async (_req, ctx) => listBills(ctx));
